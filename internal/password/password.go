// Package password hashes passwords with argon2id and decides which
// passwords are acceptable: 12 to 128 characters, not on the bundled list
// of common passwords, not the account's email address. There are no
// composition rules (NIST SP 800-63B, OWASP).
package password

import (
	"crypto/rand"
	"crypto/subtle"
	"encoding/base64"
	"errors"
	"fmt"
	"runtime"
	"strings"
	"time"

	"golang.org/x/crypto/argon2"
)

// Parameters are argon2id's cost settings.
type Parameters struct {
	// MemoryKiB, Iterations and Parallelism are argon2's m, t and p.
	MemoryKiB   uint32
	Iterations  uint32
	Parallelism uint8
}

// Current are OWASP's recommended argon2id parameters (Password Storage
// Cheat Sheet): 19 MiB of memory, 2 iterations, 1 lane. A stored hash
// with other parameters is upgraded at the next successful sign-in.
var Current = Parameters{MemoryKiB: 19 * 1024, Iterations: 2, Parallelism: 1}

const (
	saltLength = 16
	keyLength  = 32
)

// Hash returns the PHC string for pw with fresh random salt:
// $argon2id$v=19$m=19456,t=2,p=1$<salt>$<hash>.
func Hash(pw string) (string, error) {
	return hashWith(pw, Current)
}

func hashWith(pw string, p Parameters) (string, error) {
	release, err := acquire()
	if err != nil {
		return "", err
	}
	defer release()
	salt := make([]byte, saltLength)
	if _, err := rand.Read(salt); err != nil {
		return "", fmt.Errorf("generate salt: %w", err)
	}
	key := argon2.IDKey([]byte(pw), salt, p.Iterations, p.MemoryKiB, p.Parallelism, keyLength)
	enc := base64.RawStdEncoding
	return fmt.Sprintf("$argon2id$v=%d$m=%d,t=%d,p=%d$%s$%s", argon2.Version, p.MemoryKiB, p.Iterations, p.Parallelism,
		enc.EncodeToString(salt), enc.EncodeToString(key)), nil
}

// ErrMalformedHash means a stored hash is not an argon2id PHC string.
var ErrMalformedHash = errors.New("malformed password hash")

// Verify reports whether pw matches the stored hash, and whether the hash
// should be replaced because its parameters are not Current.
func Verify(pw, stored string) (ok, rehash bool, err error) {
	p, salt, key, err := parse(stored)
	if err != nil {
		return false, false, err
	}
	release, err := acquire()
	if err != nil {
		return false, false, err
	}
	defer release()
	got := argon2.IDKey([]byte(pw), salt, p.Iterations, p.MemoryKiB, p.Parallelism, uint32(len(key))) //nolint:gosec // G115: at most 64 bytes, checked by parse.
	if subtle.ConstantTimeCompare(got, key) != 1 {
		return false, false, nil
	}
	return true, p != Current, nil
}

// maxCost bounds the parameters of a stored hash Nook will compute, a
// little above Current, so a corrupted or planted row cannot make a sign-in
// allocate much more memory or time than a normal one.
var maxCost = Parameters{MemoryKiB: 64 * 1024, Iterations: 8, Parallelism: 4}

// ErrBusy means too many hashes are being computed at once; the caller
// answers "try again" rather than queue without bound. Each argon2id run
// holds Current.MemoryKiB, so unbounded concurrency (many sign-in posts at
// once) would exhaust memory.
var ErrBusy = errors.New("too many password checks at once; try again in a moment")

// slots bounds concurrent hashing: a few per CPU keeps every core busy
// without letting memory grow with the number of requests.
var slots = make(chan struct{}, 2*runtime.GOMAXPROCS(0))

// slotWait is how long a hash waits for a free slot before ErrBusy.
const slotWait = 3 * time.Second

func acquire() (release func(), err error) {
	t := time.NewTimer(slotWait)
	defer t.Stop()
	select {
	case slots <- struct{}{}:
		return func() { <-slots }, nil
	case <-t.C:
		return nil, ErrBusy
	}
}

func parse(stored string) (Parameters, []byte, []byte, error) {
	parts := strings.Split(stored, "$")
	if len(parts) != 6 || parts[0] != "" || parts[1] != "argon2id" || parts[2] != fmt.Sprintf("v=%d", argon2.Version) {
		return Parameters{}, nil, nil, ErrMalformedHash
	}
	var p Parameters
	if _, err := fmt.Sscanf(parts[3], "m=%d,t=%d,p=%d", &p.MemoryKiB, &p.Iterations, &p.Parallelism); err != nil ||
		fmt.Sprintf("m=%d,t=%d,p=%d", p.MemoryKiB, p.Iterations, p.Parallelism) != parts[3] {
		return Parameters{}, nil, nil, ErrMalformedHash
	}
	if p.MemoryKiB < 8 || p.MemoryKiB > maxCost.MemoryKiB || p.Iterations < 1 || p.Iterations > maxCost.Iterations ||
		p.Parallelism < 1 || p.Parallelism > maxCost.Parallelism {
		return Parameters{}, nil, nil, ErrMalformedHash
	}
	enc := base64.RawStdEncoding
	salt, err := enc.DecodeString(parts[4])
	if err != nil || len(salt) < 8 || len(salt) > 64 {
		return Parameters{}, nil, nil, ErrMalformedHash
	}
	key, err := enc.DecodeString(parts[5])
	if err != nil || len(key) < 16 || len(key) > 64 {
		return Parameters{}, nil, nil, ErrMalformedHash
	}
	return p, salt, key, nil
}

// dummy is a hash of a random password, checked when an account has no
// password so a sign-in for an unknown email takes as long as one for a
// known email (otherwise timing reveals who has an account).
var dummy = func() string {
	h, err := Hash(rand.Text())
	if err != nil {
		return ""
	}
	return h
}()

// VerifyNothing spends the time of a verification on a hash that matches
// nothing; its only error is ErrBusy.
func VerifyNothing(pw string) error {
	_, _, err := Verify(pw, dummy)
	return err
}

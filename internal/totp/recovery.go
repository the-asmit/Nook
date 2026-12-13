package totp

import (
	"crypto/rand"
	"crypto/sha256"
	"fmt"
	"strings"
)

// RecoveryCodeCount is how many recovery codes an account gets.
const RecoveryCodeCount = 10

// recoveryAlphabet is lower-case base32 without letters easily confused
// in print or by hand (no 0/o, 1/l/i, 8/b).
const recoveryAlphabet = "acdefghjkmnpqrstuvwxyz234679"

// recoveryLength is 16 characters: about 77 bits of randomness, so a
// SHA-256 digest is enough to store them (unlike passwords, they cannot
// be guessed from a list).
const recoveryLength = 16

// NewRecoveryCodes returns RecoveryCodeCount codes formatted for people:
// xxxx-xxxx-xxxx-xxxx.
func NewRecoveryCodes() ([]string, error) {
	out := make([]string, RecoveryCodeCount)
	buf := make([]byte, recoveryLength)
	for i := range out {
		// Rejection sampling keeps every character equally likely.
		var b strings.Builder
		for b.Len() < recoveryLength+3 {
			if _, err := rand.Read(buf); err != nil {
				return nil, fmt.Errorf("generate recovery codes: %w", err)
			}
			for _, x := range buf {
				if int(x) >= 256-256%len(recoveryAlphabet) {
					continue
				}
				if n := b.Len(); n == 4 || n == 9 || n == 14 {
					b.WriteByte('-')
				}
				if b.Len() < recoveryLength+3 {
					b.WriteByte(recoveryAlphabet[int(x)%len(recoveryAlphabet)])
				}
			}
		}
		out[i] = b.String()
	}
	return out, nil
}

// NormalizeRecoveryCode reduces a typed code to its characters: case,
// spaces and dashes do not matter.
func NormalizeRecoveryCode(code string) string {
	var b strings.Builder
	for _, r := range strings.ToLower(code) {
		if r != '-' && r != ' ' {
			b.WriteRune(r)
		}
	}
	return b.String()
}

// LooksLikeRecoveryCode reports whether a typed value could be a recovery
// code (rather than a TOTP code).
func LooksLikeRecoveryCode(code string) bool {
	return len(NormalizeRecoveryCode(code)) == recoveryLength
}

// HashRecoveryCode is the stored form of a code.
func HashRecoveryCode(code string) []byte {
	sum := sha256.Sum256([]byte(NormalizeRecoveryCode(code)))
	return sum[:]
}

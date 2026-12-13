// Package totp implements time-based one-time passwords (RFC 6238, as
// authenticator apps use them: HMAC-SHA1, 6 digits, 30-second steps) and
// the recovery codes that stand in for a lost authenticator.
package totp

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha1" //nolint:gosec // G505: RFC 6238 as every authenticator app implements it uses HMAC-SHA1, which stays secure as a MAC.
	"crypto/subtle"
	"encoding/base32"
	"encoding/binary"
	"fmt"
	"net/url"
	"strconv"
	"strings"
	"time"
)

// Period is the length of one time step; Digits the code length.
const (
	Period = 30 * time.Second
	Digits = 6
	// SecretLength is 160 bits, RFC 4226's recommendation.
	SecretLength = 20
	// skew accepts the previous and the next step, for clocks a little
	// off and a code typed as it changes.
	skew = 1
)

var b32 = base32.StdEncoding.WithPadding(base32.NoPadding)

// NewSecret returns a random secret.
func NewSecret() ([]byte, error) {
	s := make([]byte, SecretLength)
	if _, err := rand.Read(s); err != nil {
		return nil, fmt.Errorf("generate secret: %w", err)
	}
	return s, nil
}

// EncodeSecret is the secret as authenticator apps take it typed in
// (base32, no padding).
func EncodeSecret(secret []byte) string { return b32.EncodeToString(secret) }

// URI is the otpauth:// address a QR code carries for an account.
func URI(secret []byte, issuer, account string) string {
	v := url.Values{"secret": {EncodeSecret(secret)}, "issuer": {issuer}, "algorithm": {"SHA1"},
		"digits": {strconv.Itoa(Digits)}, "period": {strconv.Itoa(int(Period.Seconds()))}}
	label := url.PathEscape(issuer) + ":" + url.PathEscape(account)
	return "otpauth://totp/" + label + "?" + v.Encode()
}

// Step is the time step t falls in.
func Step(t time.Time) int64 { return t.Unix() / int64(Period.Seconds()) }

// hotp is RFC 4226's HOTP value with digits digits.
func hotp(secret []byte, counter int64, digits int) string {
	var msg [8]byte
	binary.BigEndian.PutUint64(msg[:], uint64(counter)) //nolint:gosec // G115: steps are positive.
	mac := hmac.New(sha1.New, secret)
	mac.Write(msg[:])
	sum := mac.Sum(nil)
	off := sum[len(sum)-1] & 0x0f
	value := binary.BigEndian.Uint32(sum[off:off+4]) & 0x7fffffff
	mod := uint32(1)
	for range digits {
		mod *= 10
	}
	return fmt.Sprintf("%0*d", digits, value%mod)
}

// Code is the code for step.
func Code(secret []byte, step int64) string { return hotp(secret, step, Digits) }

// Verify checks code at now and returns the step it matched. Only steps
// after lastUsed count, so a code that worked once never works again
// (the caller stores the returned step).
func Verify(secret []byte, code string, now time.Time, lastUsed int64) (int64, bool) {
	code = strings.ReplaceAll(strings.TrimSpace(code), " ", "")
	if len(code) != Digits {
		return 0, false
	}
	current := Step(now)
	for d := -skew; d <= skew; d++ {
		step := current + int64(d)
		if step <= lastUsed {
			continue
		}
		if subtle.ConstantTimeCompare([]byte(Code(secret, step)), []byte(code)) == 1 {
			return step, true
		}
	}
	return 0, false
}

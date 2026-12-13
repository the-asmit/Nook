package totp

import (
	"bytes"
	"net/url"
	"strings"
	"testing"
	"time"
)

// TestRFC6238Vectors: the SHA-1 test vectors of RFC 6238, appendix B.
func TestRFC6238Vectors(t *testing.T) {
	secret := []byte("12345678901234567890")
	for unix, want := range map[int64]string{
		59: "94287082", 1111111109: "07081804", 1111111111: "14050471",
		1234567890: "89005924", 2000000000: "69279037", 20000000000: "65353130",
	} {
		if got := hotp(secret, Step(time.Unix(unix, 0)), 8); got != want {
			t.Errorf("t=%d: %s, want %s", unix, got, want)
		}
	}
}

func TestVerify(t *testing.T) {
	secret, err := NewSecret()
	if err != nil || len(secret) != SecretLength {
		t.Fatalf("secret %d bytes, %v", len(secret), err)
	}
	now := time.Unix(1_800_000_015, 0)
	step := Step(now)
	if s, ok := Verify(secret, Code(secret, step), now, 0); !ok || s != step {
		t.Fatalf("current code: %d %v", s, ok)
	}
	if _, ok := Verify(secret, Code(secret, step), now, step); ok {
		t.Error("a code was accepted twice")
	}
	if s, ok := Verify(secret, Code(secret, step-1), now, 0); !ok || s != step-1 {
		t.Error("the previous step's code was refused")
	}
	if s, ok := Verify(secret, " "+Code(secret, step+1)[:3]+" "+Code(secret, step+1)[3:], now, 0); !ok || s != step+1 {
		t.Error("the next step's code, typed with spaces, was refused")
	}
	if _, ok := Verify(secret, Code(secret, step-2), now, 0); ok {
		t.Error("a code two steps old was accepted")
	}
	if _, ok := Verify(secret, "12345", now, 0); ok {
		t.Error("a five-digit code was accepted")
	}
}

func TestURI(t *testing.T) {
	u, err := url.Parse(URI([]byte("12345678901234567890"), "Nook", "ada@example.com"))
	if err != nil {
		t.Fatal(err)
	}
	q := u.Query()
	if u.Scheme != "otpauth" || u.Host != "totp" || u.Path != "/Nook:ada@example.com" ||
		q.Get("secret") != "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ" || q.Get("issuer") != "Nook" || q.Get("digits") != "6" {
		t.Fatalf("URI %s", u)
	}
}

func TestRecoveryCodes(t *testing.T) {
	codes, err := NewRecoveryCodes()
	if err != nil || len(codes) != RecoveryCodeCount {
		t.Fatalf("%d codes, %v", len(codes), err)
	}
	seen := map[string]bool{}
	for _, c := range codes {
		parts := strings.Split(c, "-")
		if len(parts) != 4 || len(c) != 19 || seen[c] {
			t.Fatalf("code %q", c)
		}
		for _, r := range strings.ReplaceAll(c, "-", "") {
			if !strings.ContainsRune(recoveryAlphabet, r) {
				t.Fatalf("code %q has %q", c, r)
			}
		}
		seen[c] = true
		if !LooksLikeRecoveryCode(c) || LooksLikeRecoveryCode("123456") {
			t.Fatal("recovery codes and TOTP codes must be told apart")
		}
		typed := strings.ToUpper(strings.ReplaceAll(c, "-", " "))
		if !bytes.Equal(HashRecoveryCode(typed), HashRecoveryCode(c)) {
			t.Fatalf("typing %q differently changed its hash", c)
		}
	}
}

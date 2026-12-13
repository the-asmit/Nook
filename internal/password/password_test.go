package password

import (
	"errors"
	"strings"
	"testing"
)

func TestHashAndVerify(t *testing.T) {
	h, err := Hash("correct horse battery staple")
	if err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(h, "$argon2id$v=19$m=19456,t=2,p=1$") {
		t.Fatalf("hash %q does not use the current parameters", h)
	}
	if h2, _ := Hash("correct horse battery staple"); h2 == h {
		t.Error("two hashes of one password are equal: the salt is not random")
	}
	if ok, rehash, err := Verify("correct horse battery staple", h); !ok || rehash || err != nil {
		t.Errorf("right password: ok %v, rehash %v, %v", ok, rehash, err)
	}
	if ok, _, err := Verify("correct horse battery stapler", h); ok || err != nil {
		t.Errorf("wrong password: ok %v, %v", ok, err)
	}
}

// TestOlderParametersAreUpgraded: a hash made with other parameters still
// verifies and asks to be replaced.
func TestOlderParametersAreUpgraded(t *testing.T) {
	old, err := hashWith("correct horse battery staple", Parameters{MemoryKiB: 12 * 1024, Iterations: 3, Parallelism: 1})
	if err != nil {
		t.Fatal(err)
	}
	if ok, rehash, err := Verify("correct horse battery staple", old); !ok || !rehash || err != nil {
		t.Errorf("old parameters: ok %v, rehash %v, %v", ok, rehash, err)
	}
}

// TestMalformedHashesAreRefused, including parameters that would make one
// sign-in cost much more than a normal one, and trailing junk.
func TestMalformedHashesAreRefused(t *testing.T) {
	for _, h := range []string{
		"", "plain", "$argon2i$v=19$m=19456,t=2,p=1$c2FsdHNhbHQ$a2V5a2V5a2V5a2V5a2V5a2V5",
		"$argon2id$v=18$m=19456,t=2,p=1$c2FsdHNhbHQ$a2V5a2V5a2V5a2V5a2V5a2V5",
		"$argon2id$v=19$m=4194304,t=2,p=1$c2FsdHNhbHQ$a2V5a2V5a2V5a2V5a2V5a2V5",
		"$argon2id$v=19$m=19456,t=99,p=1$c2FsdHNhbHQ$a2V5a2V5a2V5a2V5a2V5a2V5",
		"$argon2id$v=19$m=131072,t=2,p=1$c2FsdHNhbHQ$a2V5a2V5a2V5a2V5a2V5a2V5",
		"$argon2id$v=19$m=19456,t=2,p=8$c2FsdHNhbHQ$a2V5a2V5a2V5a2V5a2V5a2V5",
		"$argon2id$v=19$m=19456,t=2,p=1junk$c2FsdHNhbHQ$a2V5a2V5a2V5a2V5a2V5a2V5",
		"$argon2id$v=19$m=19456,t=2,p=1$!!$a2V5a2V5a2V5a2V5a2V5a2V5",
		"$argon2id$v=19$m=19456,t=2,p=1$c2FsdHNhbHQ$c2hvcnQ",
	} {
		if _, _, err := Verify("x", h); !errors.Is(err, ErrMalformedHash) {
			t.Errorf("%q: %v, want ErrMalformedHash", h, err)
		}
	}
}

func TestPolicy(t *testing.T) {
	if CommonCount() < 40000 {
		t.Fatalf("only %d common passwords loaded", CommonCount())
	}
	for pw, want := range map[string]error{
		"short":                        ErrTooShort,
		"elevenchars":                  ErrTooShort,
		strings.Repeat("a", 129):       ErrTooLong,
		"qwerty123456":                 ErrCommon,
		"QWERTY123456":                 ErrCommon,
		"1q2w3e4r5t6y":                 ErrCommon,
		"ada@example.com":              ErrIsEmail,
		"ADA@example.com2024":          ErrIsEmail,
		"ada.lovelace.1815":            nil,
		"twelve chars":                 nil,
		"correct horse battery staple": nil,
		"ünïcödé pässwörd":             nil,
		strings.Repeat("é", 12):        nil,
	} {
		if got := Check(pw, "ADA@example.com"); !errors.Is(got, want) {
			t.Errorf("%q: %v, want %v", pw, got, want)
		}
	}
}

func TestPolicyRefusesTheAddressName(t *testing.T) {
	if err := Check("Margaret.Hamilton", "margaret.hamilton@nasa.test"); !errors.Is(err, ErrIsEmail) {
		t.Fatalf("the address's name part as the password: %v", err)
	}
}

// TestHashingIsBounded: with every slot taken, hashing waits slotWait and
// then answers ErrBusy instead of piling up memory.
func TestHashingIsBounded(t *testing.T) {
	for range cap(slots) {
		slots <- struct{}{}
	}
	t.Cleanup(func() {
		for range cap(slots) {
			<-slots
		}
	})
	if _, err := Hash("correct horse battery staple"); !errors.Is(err, ErrBusy) {
		t.Fatalf("Hash with no free slot: %v", err)
	}
}

func TestVerifyNothingTakesTime(t *testing.T) {
	if dummy == "" {
		t.Fatal("the dummy hash was not made")
	}
	if err := VerifyNothing("anything"); err != nil {
		t.Fatal(err)
	}
}

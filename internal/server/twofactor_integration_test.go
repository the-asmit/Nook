//go:build integration

package server

import (
	"net/http"
	"net/url"
	"slices"
	"strings"
	"testing"

	"github.com/the-asmit/nook/internal/testinfra"
)

// twoFactorStep submits the second step of a password sign-in.
func (b *browser) twoFactorStep(code string) response {
	b.e.t.Helper()
	return b.postForm("/signin/two-factor", url.Values{"code": {code}}, false)
}

// atTwoFactorStep signs in with the password and checks that the browser
// now waits for a code, without a session.
func (b *browser) atTwoFactorStep(email string) {
	t := b.e.t
	t.Helper()
	r := b.passwordSignIn(email, testPassword)
	if r.url.Path != "/signin/two-factor" || r.status != http.StatusOK || !strings.Contains(r.body, `name="code"`) {
		t.Fatalf("after the password: %d at %s", r.status, r.url)
	}
	if b.sessionCookie() != "" {
		t.Fatal("a session before the second factor")
	}
}

func TestTwoFactorSignIn(t *testing.T) {
	e := startEnv(t)
	hal := newAddress("hal")
	owner := e.browser()
	owner.newPasswordUser(hal)
	// A session from more than ten minutes ago cannot enroll an
	// authenticator (a stolen one could lock the owner out).
	e.exec("UPDATE sessions SET created_at = now() - interval '11 minutes'")
	if r := owner.write(http.MethodPost, "/api/v1/me/two-factor/setup", nil); r.status != http.StatusForbidden || r.errorCode(t) != "recent_sign_in_required" {
		t.Fatalf("stale session enrolled: %d %s", r.status, r.body)
	}
	owner.passwordSignIn(hal, testPassword)
	authApp, recovery := owner.enableTwoFactor()
	if n := e.count("SELECT count(*) FROM user_recovery_codes WHERE octet_length(code_hash) = 32 AND used_at IS NULL"); n != 10 {
		t.Fatalf("hashed recovery codes = %d", n)
	}
	if n := e.count("SELECT count(*) FROM user_two_factor WHERE enabled_at IS NOT NULL AND position($1::bytea IN secret) = 0", authApp.secret); n != 1 {
		t.Fatal("the two-factor secret must be stored sealed")
	}

	b := e.browser()
	b.atTwoFactorStep(hal)
	if r := b.twoFactorStep("123456"); r.status != http.StatusUnauthorized || !strings.Contains(r.body, "not right") {
		t.Fatalf("wrong code: %d", r.status)
	}
	code := authApp.code()
	if r := b.twoFactorStep(code); !landedOnDashboard(r) {
		t.Fatalf("right code: %d at %s: %.300s", r.status, r.url, r.body)
	}
	if me := b.me(); me.SignInMethod != "password" {
		t.Fatalf("me = %+v", me)
	}

	t.Run("a code works once", func(t *testing.T) {
		b := e.browser()
		b.atTwoFactorStep(hal)
		if r := b.twoFactorStep(code); r.status != http.StatusUnauthorized {
			t.Fatalf("replayed code: %d", r.status)
		}
	})

	t.Run("a recovery code works once", func(t *testing.T) {
		b := e.browser()
		b.atTwoFactorStep(hal)
		if r := b.twoFactorStep(strings.ToLower(recovery[0])); !landedOnDashboard(r) {
			t.Fatalf("recovery code: %d %.300s", r.status, r.body)
		}
		again := e.browser()
		again.atTwoFactorStep(hal)
		if r := again.twoFactorStep(recovery[0]); r.status != http.StatusUnauthorized {
			t.Fatalf("used recovery code: %d", r.status)
		}
		var info struct {
			TwoFactor struct {
				Enabled       bool  `json:"enabled"`
				RecoveryCodes int64 `json:"recovery_codes"`
			} `json:"two_factor"`
		}
		b.api(http.MethodGet, "/api/v1/me/sign-in", nil, nil).json(t, &info)
		if !info.TwoFactor.Enabled || info.TwoFactor.RecoveryCodes != 9 {
			t.Fatalf("two-factor = %+v", info.TwoFactor)
		}
	})

	// Two TOTP codes per 30 seconds are all a sign-in can use (the current
	// step and one ahead, each once), so later sign-ins use recovery codes.
	var codes struct {
		RecoveryCodes []string `json:"recovery_codes"`
	}
	t.Run("renewed recovery codes replace the old ones", func(t *testing.T) {
		r := owner.write(http.MethodPost, "/api/v1/me/two-factor/recovery-codes", nil)
		mustStatus(t, r, http.StatusOK, "renew")
		r.json(t, &codes)
		b := e.browser()
		b.atTwoFactorStep(hal)
		if r := b.twoFactorStep(recovery[1]); r.status != http.StatusUnauthorized {
			t.Fatalf("an old recovery code still works: %d", r.status)
		}
		if r := b.twoFactorStep(codes.RecoveryCodes[0]); !landedOnDashboard(r) {
			t.Fatalf("a new recovery code: %d", r.status)
		}
	})

	t.Run("a step started before the password changed cannot finish", func(t *testing.T) {
		b := e.browser()
		b.atTwoFactorStep(hal)
		// What a change, reset or removal of the password does to the row.
		e.exec("UPDATE user_passwords SET updated_at = now() + interval '1 second'")
		if r := b.twoFactorStep(codes.RecoveryCodes[2]); landedOnDashboard(r) {
			t.Fatalf("finished after the password changed: %d at %s", r.status, r.url)
		}
		again := e.browser()
		again.atTwoFactorStep(hal)
		if r := again.twoFactorStep(codes.RecoveryCodes[2]); !landedOnDashboard(r) {
			t.Fatalf("a step started afterwards: %d %.300s", r.status, r.body)
		}
	})

	t.Run("turning it off needs a recent sign-in", func(t *testing.T) {
		e.exec("UPDATE sessions SET created_at = now() - interval '11 minutes'")
		if r := owner.write(http.MethodDelete, "/api/v1/me/two-factor", nil); r.status != http.StatusForbidden || r.errorCode(t) != "recent_sign_in_required" {
			t.Fatalf("stale session: %d %s", r.status, r.body)
		}
		fresh := e.browser()
		fresh.atTwoFactorStep(hal)
		if r := fresh.twoFactorStep(codes.RecoveryCodes[1]); !landedOnDashboard(r) {
			t.Fatalf("recovery code: %d", r.status)
		}
		mustStatus(t, fresh.write(http.MethodDelete, "/api/v1/me/two-factor", nil), http.StatusNoContent, "turn off")
		if r := e.browser().passwordSignIn(hal, testPassword); !landedOnDashboard(r) {
			t.Fatalf("sign-in without two-factor: %d at %s", r.status, r.url)
		}
	})

	got := e.auditActions()
	for _, want := range []string{"auth.two_factor_enable", "auth.recovery_code_use", "auth.recovery_codes_renew", "auth.two_factor_disable"} {
		if !slices.Contains(got, want) {
			t.Errorf("audit lacks %s: %v", want, got)
		}
	}
}

// TestRequiredTwoFactor: with the admin setting on, a password account
// without two-factor gets a session that can only set it up.
func TestRequiredTwoFactor(t *testing.T) {
	e := startEnv(t)
	ida := newAddress("ida")
	e.browser().newPasswordUser(ida)
	admin := e.browser()
	admin.signIn(testinfra.DexAlice)
	mustStatus(t, admin.write(http.MethodPut, "/api/v1/admin/settings", map[string]bool{"open_signup": false, "require_two_factor": true}), http.StatusOK, "require two-factor")

	b := e.browser()
	if r := b.passwordSignIn(ida, testPassword); r.url.Path != "/account/two-factor" {
		t.Fatalf("a password sign-in without two-factor went to %s", r.url)
	}
	if me := b.me(); !me.TwoFactorSetupOn {
		t.Fatalf("me = %+v", me)
	}
	if r := b.api(http.MethodGet, "/api/v1/workspaces", nil, nil); r.status != http.StatusForbidden || r.errorCode(t) != "two_factor_setup_required" {
		t.Fatalf("limited session listed workspaces: %d %s", r.status, r.body)
	}
	// Someone else who knows the password also gets a limited session; the
	// owner enrolling must not turn it into a full one.
	other := e.browser()
	other.passwordSignIn(ida, testPassword)
	twoFactorOf := func() bool {
		var users struct {
			Items []struct {
				Email     string `json:"email"`
				TwoFactor bool   `json:"two_factor"`
			} `json:"items"`
		}
		admin.api(http.MethodGet, "/api/v1/admin/users?limit=100", nil, nil).json(t, &users)
		for _, u := range users.Items {
			if u.Email == ida {
				return u.TwoFactor
			}
		}
		t.Fatalf("%s not in the admin's user list", ida)
		return false
	}
	if twoFactorOf() {
		t.Fatal("admins see two-factor before it was set up")
	}
	b.enableTwoFactor()
	if !twoFactorOf() {
		t.Fatal("admins do not see that two-factor is on")
	}
	if s := other.api(http.MethodGet, "/api/v1/me", nil, nil).status; s != http.StatusUnauthorized {
		t.Fatalf("the other limited session survived the enrollment: %d", s)
	}
	mustStatus(t, b.api(http.MethodGet, "/api/v1/workspaces", nil, nil), http.StatusOK, "after setting up two-factor")
	if r := b.write(http.MethodDelete, "/api/v1/me/two-factor", nil); r.status != http.StatusConflict || r.errorCode(t) != "two_factor_required" {
		t.Fatalf("turned off required two-factor: %d %s", r.status, r.body)
	}
	// The setting covers password accounts; a provider sign-in relies on
	// the provider's own checks.
	if me := admin.me(); me.TwoFactorSetupOn {
		t.Fatal("an OIDC session was limited")
	}
}

// TestDeviceLoginWithPasswordAndTwoFactor: `nook login` works for an
// account that signs in with a password and a second factor.
func TestDeviceLoginWithPasswordAndTwoFactor(t *testing.T) {
	e := startEnv(t)
	pia := newAddress("pia")
	setup := e.browser()
	setup.newPasswordUser(pia)
	authApp, _ := setup.enableTwoFactor()

	d := e.startDevice(t)
	b := e.browser()
	// The approval page sends a signed-out browser to sign in first.
	if r := b.get(d.VerificationURIComplete); r.url.Path != "/signin" {
		t.Fatalf("approval page signed out: %s", r.url)
	}
	b.atTwoFactorStep(pia)
	if r := b.twoFactorStep(authApp.code()); !landedOnDashboard(r) {
		t.Fatalf("second factor: %d", r.status)
	}
	b.postForm("/device", url.Values{"user_code": {d.UserCode}}, true)
	if r := b.postForm("/device/decision", url.Values{"user_code": {d.UserCode}, "decision": {"approve"}}, true); !strings.Contains(r.body, "Device approved") {
		t.Fatalf("approve: %d %.300s", r.status, r.body)
	}
	e.allowNextPoll()
	var tok struct {
		AccessToken string `json:"access_token"`
	}
	r := e.poll(d.DeviceCode)
	mustStatus(t, r, http.StatusOK, "token")
	r.json(t, &tok)
	if me := e.bearer(tok.AccessToken, http.MethodGet, "/api/v1/me", nil); me.status != http.StatusOK || !strings.Contains(me.body, pia) {
		t.Fatalf("token: %d %s", me.status, me.body)
	}
}

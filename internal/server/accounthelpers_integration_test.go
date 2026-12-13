//go:build integration

package server

import (
	"crypto/rand"
	"encoding/base32"
	"html"
	"net/http"
	"net/url"
	"regexp"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/the-asmit/nook/internal/totp"
)

// testPassword passes the password rules (length, not common, not the
// address).
const testPassword = "quiet harbor lantern 4127"

// newAddress returns an address in the allowed domain that no other test
// uses (Mailpit keeps every message of the package's run).
func newAddress(name string) string {
	return name + "-" + strings.ToLower(rand.Text()[:8]) + "@nook.test"
}

// mailLink returns the link to path (on the server) in an email's text.
func mailLink(t *testing.T, text, path string) string {
	t.Helper()
	m := regexp.MustCompile(`https?://\S+` + regexp.QuoteMeta(path) + `\S*`).FindString(text)
	if m == "" {
		t.Fatalf("no %s link in the email:\n%s", path, text)
	}
	return m
}

// eventuallyAudited waits until the audit log has action (some are
// written after the answer, so their timing reveals nothing).
func (e *env) eventuallyAudited(action string) {
	e.t.Helper()
	eventually(e.t, 10*time.Second, "audit "+action, func() bool { return slices.Contains(e.auditActions(), action) })
}

// mustStatus stops the test unless r has status want.
func mustStatus(t *testing.T, r response, want int, what string) {
	t.Helper()
	if r.status != want {
		t.Fatalf("%s: status %d, want %d: %.500s", what, r.status, want, r.body)
	}
}

// get fetches a server path (or absolute URL), following redirects.
func (b *browser) get(target string) response {
	b.e.t.Helper()
	if strings.HasPrefix(target, "/") {
		target = b.e.base + target
	}
	return send(b.e.t, b.c, newRequest(b.e.t, http.MethodGet, target, http.NoBody))
}

// signUp asks for an account and returns the page shown.
func (b *browser) signUp(email string) response {
	b.e.t.Helper()
	return b.postForm("/signup", url.Values{"email": {email}, "name": {"Test Person"}}, false)
}

// verifyLink returns the link in the newest sign-up email to email.
func verifyLink(t *testing.T, email string) string {
	t.Helper()
	return mailLink(t, shared.mailpit.WaitFor(t, email, "Confirm your email address").Text, "/verify?token=")
}

// confirm opens the verification link of the newest email to email and
// chooses pw (twice: again) on its page.
func (b *browser) confirm(email, pw, again string) response {
	t := b.e.t
	t.Helper()
	link := verifyLink(t, email)
	r := b.get(link)
	if r.status != http.StatusOK || !strings.Contains(r.body, html.EscapeString(email)) {
		t.Fatalf("verification page: %d %.300s", r.status, r.body)
	}
	// The token leaves the address bar (and history) once the page opens.
	if r.url.Path != "/verify" || r.url.RawQuery != "" {
		t.Fatalf("the verification page stayed at %s", r.url)
	}
	u, err := url.Parse(link)
	if err != nil {
		t.Fatal(err)
	}
	return b.postForm("/verify", url.Values{"token": {u.Query().Get("token")}, "password": {pw}, "password_again": {again}}, false)
}

// passwordSignIn submits the email and password form.
func (b *browser) passwordSignIn(email, pw string) response {
	b.e.t.Helper()
	return b.signInTo(email, pw, "/")
}

// signInTo signs in with the password, asking to come back to returnTo.
func (b *browser) signInTo(email, pw, returnTo string) response {
	b.e.t.Helper()
	return b.postForm("/signin", url.Values{"email": {email}, "password": {pw}, "return_to": {returnTo}}, false)
}

// newPasswordUser creates and verifies an account, and signs this browser
// in with it.
func (b *browser) newPasswordUser(email string) {
	t := b.e.t
	t.Helper()
	mustStatus(t, b.signUp(email), http.StatusOK, "sign up")
	if r := b.confirm(email, testPassword, testPassword); r.url.Path != "/signin" || r.url.Query().Get("notice") != "verified" {
		t.Fatalf("after confirming: %s %d", r.url, r.status)
	}
	if r := b.passwordSignIn(email, testPassword); !landedOnDashboard(r) {
		t.Fatalf("password sign-in: %d at %s: %.300s", r.status, r.url, r.body)
	}
}

// me returns the session's /api/v1/me.
func (b *browser) me() (m struct {
	User struct {
		ID    string `json:"id"`
		Email string `json:"email"`
	} `json:"user"`
	SignInMethod     string `json:"sign_in_method"`
	TwoFactorSetupOn bool   `json:"two_factor_setup_required"`
}) {
	b.e.t.Helper()
	r := b.api(http.MethodGet, "/api/v1/me", nil, nil)
	mustStatus(b.e.t, r, http.StatusOK, "me")
	r.json(b.e.t, &m)
	return m
}

// write sends a state-changing API request as the dashboard would.
func (b *browser) write(method, path string, body any) response {
	b.e.t.Helper()
	return b.api(method, path, body, map[string]string{"Origin": b.e.base, "X-CSRF-Token": b.csrf()})
}

// authenticator is a TOTP app holding a secret from setup.
type authenticator struct {
	t      *testing.T
	secret []byte
	last   int64
}

func newAuthenticator(t *testing.T, key string) *authenticator {
	t.Helper()
	secret, err := base32.StdEncoding.WithPadding(base32.NoPadding).DecodeString(key)
	if err != nil {
		t.Fatalf("decode the two-factor key: %v", err)
	}
	return &authenticator{t: t, secret: secret}
}

// code returns a code for a time step no earlier code used: the server
// accepts each step once, so a second sign-in in the same 30 seconds
// uses the next step (within the allowed clock skew).
func (a *authenticator) code() string {
	step := max(totp.Step(time.Now()), a.last+1)
	if step > totp.Step(time.Now())+1 {
		a.t.Fatal("ran out of two-factor time steps; the test signs in too often")
	}
	a.last = step
	return totp.Code(a.secret, step)
}

// enableTwoFactor sets up two-factor for the signed-in user and returns
// the authenticator and the recovery codes.
func (b *browser) enableTwoFactor() (*authenticator, []string) {
	t := b.e.t
	t.Helper()
	var setup struct {
		Key string   `json:"key"`
		URI string   `json:"uri"`
		QR  []string `json:"qr"`
	}
	r := b.write(http.MethodPost, "/api/v1/me/two-factor/setup", nil)
	mustStatus(t, r, http.StatusOK, "two-factor setup")
	r.json(t, &setup)
	if !strings.HasPrefix(setup.URI, "otpauth://totp/") || len(setup.QR) < 21 || len(setup.QR[0]) != len(setup.QR) {
		t.Fatalf("setup = %+v", setup)
	}
	auth := newAuthenticator(t, setup.Key)
	mustStatus(t, b.write(http.MethodPost, "/api/v1/me/two-factor/enable", map[string]string{"code": "000000"}), http.StatusBadRequest, "wrong code")
	var codes struct {
		RecoveryCodes []string `json:"recovery_codes"`
	}
	r = b.write(http.MethodPost, "/api/v1/me/two-factor/enable", map[string]string{"code": auth.code()})
	mustStatus(t, r, http.StatusOK, "enable two-factor")
	r.json(t, &codes)
	if len(codes.RecoveryCodes) != 10 {
		t.Fatalf("recovery codes = %v", codes.RecoveryCodes)
	}
	return auth, codes.RecoveryCodes
}

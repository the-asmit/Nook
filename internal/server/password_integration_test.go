//go:build integration

package server

import (
	"context"
	"html"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"testing"
)

func TestPasswordSignUpVerifyAndSignIn(t *testing.T) {
	e := startEnv(t)
	b := e.browser()
	page := b.get("/signin")
	for _, want := range []string{`name="password"`, "Continue with Google", "Continue with GitHub", "Continue with single sign-on", `href="/signup"`} {
		if !strings.Contains(page.body, want) {
			t.Errorf("sign-in page lacks %q", want)
		}
	}

	// Empty fields are answered next to each field, keep what was typed,
	// and never count as a failed attempt.
	empty := b.signInTo("", "", "/")
	if empty.status != http.StatusUnprocessableEntity || !strings.Contains(empty.body, `id="email-error"`) ||
		!strings.Contains(empty.body, "Enter your email address.") || !strings.Contains(empty.body, "Enter your password.") {
		t.Fatalf("empty sign-in: %d %.400s", empty.status, empty.body)
	}
	half := b.signInTo("someone@nook.test", "", "/")
	if half.status != http.StatusUnprocessableEntity || strings.Contains(half.body, "Enter your email address.") ||
		!strings.Contains(half.body, `value="someone@nook.test"`) || !strings.Contains(half.body, `aria-describedby="password-error" aria-invalid="true"`) {
		t.Fatalf("sign-in without a password: %d %.400s", half.status, half.body)
	}
	if n := e.count("SELECT count(*) FROM audit_log WHERE action = 'auth.sign_in_failed'"); n != 0 {
		t.Fatalf("an empty form was recorded as a sign-in attempt (%d)", n)
	}

	carol := newAddress("carol")
	r := b.signUp(carol)
	mustStatus(t, r, http.StatusOK, "sign up")
	if !strings.Contains(r.body, "Check your email") || strings.Contains(r.body, `name="password"`) {
		t.Fatalf("after sign-up: %.300s", r.body)
	}
	verifyLink(t, carol)
	if n := e.count("SELECT count(*) FROM users"); n != 0 {
		t.Fatal("an account exists before the address was confirmed")
	}
	if n := e.count("SELECT count(*) FROM email_tokens WHERE octet_length(token_hash) = 32 AND purpose = 'verify'"); n != 1 {
		t.Fatal("the link must be stored hashed")
	}
	// The password is chosen on the link's page, by whoever got the email.
	if bad := b.confirm(carol, testPassword, testPassword+"x"); bad.status != http.StatusBadRequest || !strings.Contains(bad.body, "not the same") {
		t.Fatalf("different passwords: %d", bad.status)
	}
	for _, pw := range []string{"short", "password1234", carol + "1"} {
		if weak := b.confirm(carol, pw, pw); weak.status != http.StatusBadRequest || !strings.Contains(weak.body, `role="alert"`) {
			t.Errorf("weak password %q: %d", pw, weak.status)
		}
	}
	r = b.confirm(carol, testPassword, testPassword)
	if r.url.Path != "/signin" || r.url.Query().Get("notice") != "verified" {
		t.Fatalf("after confirming: %s", r.url)
	}
	// The sign-in page knows the address (from a cookie, not the URL), once.
	if !strings.Contains(r.body, `value="`+html.EscapeString(carol)+`"`) || strings.Contains(r.url.RawQuery, "carol") {
		t.Fatalf("the verified address is not prefilled: %s %.500s", r.url, r.body)
	}
	if strings.Contains(b.get("/signin").body, html.EscapeString(carol)) {
		t.Fatal("the address is prefilled again on a later visit")
	}
	if n := e.count("SELECT count(*) FROM users u JOIN user_passwords p ON p.user_id = u.id WHERE u.email = $1 AND p.hash LIKE '$argon2id$%'", carol); n != 1 {
		t.Fatal("confirming did not create the account with its argon2id-hashed password")
	}
	// The link works once.
	if r := b.get(verifyLink(t, carol)); r.status != http.StatusBadRequest || !strings.Contains(r.body, "no longer valid") {
		t.Fatalf("used link: %d %.300s", r.status, r.body)
	}
	if b.sessionCookie() != "" {
		t.Fatal("confirming an address signed the browser in")
	}

	// A wrong password and an unknown address get the same answer.
	wrong := b.passwordSignIn(carol, "not the password at all")
	unknown := b.passwordSignIn(newAddress("nobody"), testPassword)
	if wrong.status != http.StatusUnauthorized || unknown.status != http.StatusUnauthorized ||
		!strings.Contains(wrong.body, "not right") || !strings.Contains(unknown.body, "not right") {
		t.Fatalf("wrong password %d, unknown address %d", wrong.status, unknown.status)
	}

	if r := b.passwordSignIn(carol, testPassword); !landedOnDashboard(r) {
		t.Fatalf("sign-in: %d at %s: %.300s", r.status, r.url, r.body)
	}
	if me := b.me(); me.User.Email != carol || me.SignInMethod != "password" || me.TwoFactorSetupOn {
		t.Fatalf("me = %+v", me)
	}
	if n := e.count("SELECT count(*) FROM sessions WHERE method = 'password' AND revoked_at IS NULL"); n != 1 {
		t.Fatal("expected one password session")
	}
	if info := b.signInInfo(); len(info.Methods) != 1 || info.Methods[0].LastUsed == nil {
		t.Fatalf("the password's last use is not shown: %+v", info.Methods)
	}
	for _, want := range []string{"user.create", "auth.email_verify", "auth.sign_in_failed", "auth.sign_in"} {
		e.eventuallyAudited(want)
	}
}

// TestSignUpDoesNotRevealAccounts: the page is the same for a new
// address, one with an account and one the policy refuses; only the
// email differs, and it goes to the address's owner.
func TestSignUpDoesNotRevealAccounts(t *testing.T) {
	e := startEnv(t)
	existing := newAddress("dana")
	e.browser().newPasswordUser(existing)
	outsider := "erin-" + strings.ToLower(newAddress("x")[:6]) + "@outside.test"

	var answers []string
	for _, addr := range []string{newAddress("fresh"), existing, outsider} {
		r := e.browser().signUp(addr)
		mustStatus(t, r, http.StatusOK, "sign up "+addr)
		answers = append(answers, strings.ReplaceAll(r.body, addr, "ADDRESS"))
	}
	if answers[0] != answers[1] || answers[1] != answers[2] {
		t.Fatal("the sign-up answer differs between a new address, one with an account and a refused one")
	}
	if m := shared.mailpit.WaitFor(t, existing, "You already have a Nook account"); !strings.Contains(m.Text, "/signin") {
		t.Fatalf("account-exists email: %s", m.Text)
	}
	shared.mailpit.WaitFor(t, outsider, "Your Nook sign-up")
	if n := e.count("SELECT count(*) FROM users"); n != 1 {
		t.Fatalf("users = %d, want only the existing one", n)
	}

	// Only a malformed address is refused on the page.
	if r := e.browser().signUp("not an address"); r.status != http.StatusBadRequest || !strings.Contains(r.body, `role="alert"`) {
		t.Errorf("malformed address: %d", r.status)
	}
}

func TestOpenSignUpSetting(t *testing.T) {
	e := startEnv(t)
	admin := e.browser()
	admin.signIn("alice@nook.test")
	outsider := "olga-" + strings.ToLower(newAddress("x")[:6]) + "@outside.test"
	e.browser().signUp(outsider)
	shared.mailpit.WaitFor(t, outsider, "Your Nook sign-up")

	var settings struct {
		OpenSignup bool `json:"open_signup"`
		Methods    []struct {
			Method string `json:"method"`
		} `json:"methods"`
	}
	r := admin.write(http.MethodPut, "/api/v1/admin/settings", map[string]bool{"open_signup": true, "require_two_factor": false})
	mustStatus(t, r, http.StatusOK, "open sign-up")
	r.json(t, &settings)
	var methods []string
	for _, m := range settings.Methods {
		methods = append(methods, m.Method)
	}
	if !settings.OpenSignup || !slices.Equal(methods, []string{"password", "google", "github", "oidc"}) {
		t.Fatalf("settings = %+v (the methods come from NOOK_AUTH_METHODS)", settings)
	}
	// The methods are configuration, not a setting.
	if r := admin.write(http.MethodPut, "/api/v1/admin/settings", map[string]any{"open_signup": true, "require_two_factor": false, "methods": []string{}}); r.status != http.StatusBadRequest {
		t.Fatalf("methods accepted as a setting: %d", r.status)
	}
	b := e.browser()
	b.signUp(outsider)
	if r := b.confirm(outsider, testPassword, testPassword); r.url.Query().Get("notice") != "verified" {
		t.Fatalf("open sign-up: %s %d %.300s", r.url, r.status, r.body)
	}
	if r := b.passwordSignIn(outsider, testPassword); !landedOnDashboard(r) {
		t.Fatalf("sign-in: %d %.300s", r.status, r.body)
	}
	// Only admins change settings.
	if r := b.write(http.MethodPut, "/api/v1/admin/settings", map[string]bool{"open_signup": false}); r.status != http.StatusForbidden {
		t.Fatalf("member changed settings: %d", r.status)
	}
	if !slices.Contains(e.auditActions(), "settings.update") {
		t.Fatal("settings change not audited")
	}
}

func TestPasswordResetSignsOutEverywhere(t *testing.T) {
	e := startEnv(t)
	dave := newAddress("dave")
	b1, b2 := e.browser(), e.browser()
	b1.newPasswordUser(dave)
	if r := b2.passwordSignIn(dave, testPassword); !landedOnDashboard(r) {
		t.Fatal("second sign-in failed")
	}

	unknown := newAddress("ghost")
	pages := []string{}
	for _, addr := range []string{dave, unknown} {
		r := e.browser().postForm("/forgot", url.Values{"email": {addr}}, false)
		mustStatus(t, r, http.StatusOK, "forgot "+addr)
		pages = append(pages, strings.ReplaceAll(r.body, addr, "ADDRESS"))
	}
	if pages[0] != pages[1] {
		t.Fatal("the reset answer reveals whether the address has an account")
	}
	shared.mailpit.WaitFor(t, unknown, "Nook password reset")
	link := mailLink(t, shared.mailpit.WaitFor(t, dave, "Reset your Nook password").Text, "/reset?token=")
	token := link[strings.Index(link, "token=")+len("token="):]

	r := e.browser()
	page := r.get(link)
	mustStatus(t, page, http.StatusOK, "reset page")
	if page.url.Path != "/reset" || page.url.RawQuery != "" {
		t.Fatalf("the reset page stayed at %s", page.url)
	}
	mustStatus(t, r.postForm("/reset", url.Values{"token": {token}, "password": {"short"}, "password_again": {"short"}}, false), http.StatusBadRequest, "weak new password")
	const next = "amber valley compass 9083"
	done := r.postForm("/reset", url.Values{"token": {token}, "password": {next}, "password_again": {next}}, false)
	if done.url.Path != "/signin" || done.url.Query().Get("notice") != "reset" {
		t.Fatalf("after reset: %s %d", done.url, done.status)
	}
	if !strings.Contains(done.body, `value="`+html.EscapeString(dave)+`"`) {
		t.Fatal("the address is not prefilled after a reset")
	}
	for i, b := range []*browser{b1, b2} {
		if s := b.api(http.MethodGet, "/api/v1/me", nil, nil).status; s != http.StatusUnauthorized {
			t.Errorf("session %d survived the reset: %d", i+1, s)
		}
	}
	shared.mailpit.WaitFor(t, dave, "Your Nook password was changed")
	if r := e.browser().passwordSignIn(dave, testPassword); r.status != http.StatusUnauthorized {
		t.Fatalf("old password still works: %d", r.status)
	}
	if r := e.browser().passwordSignIn(dave, next); !landedOnDashboard(r) {
		t.Fatalf("new password: %d %.300s", r.status, r.body)
	}
	if r := e.browser().get(link); r.status != http.StatusBadRequest {
		t.Fatalf("reset link worked twice: %d", r.status)
	}
	got := e.auditActions()
	for _, want := range []string{"auth.password_reset_request", "auth.password_reset"} {
		if !slices.Contains(got, want) {
			t.Errorf("audit lacks %s: %v", want, got)
		}
	}
}

func TestChangePasswordNeedsTheCurrentOne(t *testing.T) {
	e := startEnv(t)
	fay := newAddress("fay")
	b1, b2 := e.browser(), e.browser()
	b1.newPasswordUser(fay)
	b2.passwordSignIn(fay, testPassword)
	const next = "copper meadow signal 5521"
	if r := b1.write(http.MethodPut, "/api/v1/me/password", map[string]string{"current": "wrong wrong wrong", "new": next}); r.status != http.StatusBadRequest || r.errorCode(t) != "wrong_password" {
		t.Fatalf("wrong current password: %d %s", r.status, r.body)
	}
	// Guessing the current password slows down like signing in (429, not an error).
	for range 5 {
		b1.write(http.MethodPut, "/api/v1/me/password", map[string]string{"current": "wrong wrong wrong", "new": next})
	}
	if r := b1.write(http.MethodPut, "/api/v1/me/password", map[string]string{"current": testPassword, "new": next}); r.status != http.StatusTooManyRequests || r.header.Get("Retry-After") == "" {
		t.Fatalf("after 6 wrong current passwords: %d %s", r.status, r.body)
	}
	// The wait is about a second; clear it rather than sleep.
	if err := redisClient(t).Del(context.Background(), "nook:backoff:signin_account:user:"+b1.me().User.ID).Err(); err != nil {
		t.Fatal(err)
	}
	// A CLI login approved from another session but not collected yet.
	cli := e.startDevice(t)
	if r := b2.postForm("/device/decision", url.Values{"user_code": {cli.UserCode}, "decision": {"approve"}}, true); !strings.Contains(r.body, "Device approved") {
		t.Fatalf("approve: %d %.300s", r.status, r.body)
	}
	mustStatus(t, b1.write(http.MethodPut, "/api/v1/me/password", map[string]string{"current": testPassword, "new": next}), http.StatusNoContent, "change password")
	if r := e.poll(cli.DeviceCode); r.errorCode(t) != "expired_token" {
		t.Fatalf("a device approved before the change still got: %d %s", r.status, r.body)
	}
	if s := b1.api(http.MethodGet, "/api/v1/me", nil, nil).status; s != http.StatusOK {
		t.Fatalf("the session that changed it was signed out: %d", s)
	}
	if s := b2.api(http.MethodGet, "/api/v1/me", nil, nil).status; s != http.StatusUnauthorized {
		t.Fatalf("another session survived the change: %d", s)
	}
	shared.mailpit.WaitFor(t, fay, "Your Nook password was changed")
	if r := e.browser().passwordSignIn(fay, next); !landedOnDashboard(r) {
		t.Fatalf("new password: %d", r.status)
	}
}

// TestPasswordSignInSlowsDown: after five free wrong passwords each
// failure makes the account (or the unknown address) wait, growing from a
// second, instead of locking it; the right password does not skip the
// wait. The attempt after the sixth failure comes well within that second.
func TestPasswordSignInSlowsDown(t *testing.T) {
	e := startEnv(t)
	gus := newAddress("gus")
	e.browser().newPasswordUser(gus)
	for _, addr := range []string{gus, newAddress("nobody")} {
		b := e.browser()
		for i := range 6 {
			if r := b.passwordSignIn(addr, "wrong password number"); r.status != http.StatusUnauthorized {
				t.Fatalf("%s attempt %d: %d", addr, i+1, r.status)
			}
		}
		r := b.passwordSignIn(addr, testPassword)
		if r.status != http.StatusTooManyRequests || r.header.Get("Retry-After") != "1" {
			t.Fatalf("%s after 6 failures: %d Retry-After %q", addr, r.status, r.header.Get("Retry-After"))
		}
	}
}

// TestSignInGoesWhereTheUserBelongs: a return path left in the browser by
// someone else (their workspace) is not followed; one's own is; and a
// signed-in browser opening /signin is sent on, unless it is signing in
// again on purpose.
func TestSignInGoesWhereTheUserBelongs(t *testing.T) {
	e := startEnv(t)
	amy, ben := newAddress("amy"), newAddress("ben")
	a, b := e.browser(), e.browser()
	a.newPasswordUser(amy)
	b.newPasswordUser(ben)
	slugOf := func(br *browser) string {
		var ws struct {
			Items []struct {
				Slug string `json:"slug"`
			} `json:"items"`
		}
		br.api(http.MethodGet, "/api/v1/workspaces", nil, nil).json(t, &ws)
		if len(ws.Items) != 1 {
			t.Fatalf("workspaces = %+v", ws.Items)
		}
		return ws.Items[0].Slug
	}
	amyWS, benWS := slugOf(a), slugOf(b)

	again := e.browser()
	if r := again.signInTo(ben, testPassword, "/w/"+amyWS+"/members"); !landedOnDashboard(r) {
		t.Fatalf("someone else's workspace: landed on %s (%d)", r.url, r.status)
	}
	other := e.browser()
	if r := other.signInTo(ben, testPassword, "/w/"+benWS+"/members"); r.url.Path != "/w/"+benWS+"/members" {
		t.Fatalf("own workspace: landed on %s", r.url)
	}

	if r := other.get("/signin?return_to=%2Faccount"); r.url.Path != "/account" {
		t.Fatalf("a signed-in browser stayed on the sign-in page: %s", r.url)
	}
	if r := other.get("/signin?notice=reauth&return_to=%2Faccount"); r.url.Path != "/signin" || !strings.Contains(r.body, `name="password"`) {
		t.Fatalf("signing in again on purpose: %s %d", r.url, r.status)
	}
}

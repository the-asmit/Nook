//go:build integration

package server

import (
	"crypto/rand"
	"math/big"
	"net/http"
	"net/url"
	"slices"
	"strconv"
	"strings"
	"testing"

	"github.com/the-asmit/nook/internal/identity/idptest"
)

// googlePerson returns a new person at the fake Google with address email.
func googlePerson(email string) idptest.Person {
	return idptest.Person{Subject: "g-" + rand.Text()[:12], Email: email, EmailVerified: true, Name: "Gina Test"}
}

// githubUser returns a new GitHub account whose verified primary address
// is email.
func githubUser(t *testing.T, email string) idptest.GitHubUser {
	t.Helper()
	n, err := rand.Int(rand.Reader, big.NewInt(1<<40))
	if err != nil {
		t.Fatal(err)
	}
	return idptest.GitHubUser{ID: n.Int64() + 1, Login: "octo-" + strconv.FormatInt(n.Int64(), 36), Name: "Octo Test",
		Emails: []idptest.GitHubEmail{
			{Email: "octo-" + strconv.FormatInt(n.Int64(), 36) + "@users.noreply.github.com", Verified: true},
			{Email: email, Primary: true, Verified: true},
		}}
}

// providerSignIn signs in with method at its fake (whoever the fake signs in).
func (b *browser) providerSignIn(method string) response {
	b.e.t.Helper()
	return b.get("/auth/login/" + method + "?return_to=/")
}

// link links method to the signed-in account as the account page does:
// the API starts the flow, then the browser goes to the provider and back.
// It returns the API's answer when that is an error.
func (b *browser) link(method string) response {
	b.e.t.Helper()
	r := b.write(http.MethodPost, "/api/v1/me/sign-in/link/"+method, nil)
	if r.status != http.StatusOK {
		return r
	}
	var start struct {
		RedirectURL string `json:"redirect_url"`
	}
	r.json(b.e.t, &start)
	return b.get(start.RedirectURL)
}

type signInInfo struct {
	Methods []struct {
		ID       string  `json:"id"`
		Method   string  `json:"method"`
		Email    string  `json:"email"`
		LastUsed *string `json:"last_used_at"`
	} `json:"methods"`
	Providers []struct {
		Method string `json:"method"`
	} `json:"providers"`
	RecentSignIn bool `json:"recent_sign_in"`
}

func (b *browser) signInInfo() signInInfo {
	b.e.t.Helper()
	var info signInInfo
	r := b.api(http.MethodGet, "/api/v1/me/sign-in", nil, nil)
	mustStatus(b.e.t, r, http.StatusOK, "sign-in methods")
	r.json(b.e.t, &info)
	return info
}

func (i signInInfo) methods() []string {
	var out []string
	for _, m := range i.Methods {
		out = append(out, m.Method)
	}
	slices.Sort(out)
	return out
}

func TestGoogleAndGitHubSignIn(t *testing.T) {
	e := startEnv(t)

	gina := newAddress("gina")
	shared.google.SignInAs(googlePerson(gina))
	b := e.browser()
	if r := b.providerSignIn("google"); !landedOnDashboard(r) {
		t.Fatalf("Google sign-in: %d at %s: %.300s", r.status, r.url, r.body)
	}
	if me := b.me(); me.User.Email != gina || me.SignInMethod != "google" {
		t.Fatalf("me = %+v", me)
	}
	if n := e.count("SELECT count(*) FROM user_identities WHERE method = 'google' AND issuer = $1", shared.google.Issuer()); n != 1 {
		t.Fatal("no Google identity")
	}

	otto := newAddress("otto")
	user := githubUser(t, otto)
	shared.github.SignInAs(user)
	b = e.browser()
	if r := b.providerSignIn("github"); !landedOnDashboard(r) {
		t.Fatalf("GitHub sign-in: %d at %s: %.300s", r.status, r.url, r.body)
	}
	if me := b.me(); me.User.Email != otto || me.SignInMethod != "github" {
		t.Fatalf("me = %+v: the verified primary address is the account's", me)
	}
	if n := e.count("SELECT count(*) FROM user_identities WHERE method = 'github' AND subject = $1", strconv.FormatInt(user.ID, 10)); n != 1 {
		t.Fatal("the GitHub identity's subject must be the numeric user ID")
	}

	t.Run("an unverified address is refused", func(t *testing.T) {
		p := googlePerson(newAddress("unverified"))
		p.EmailVerified = false
		shared.google.SignInAs(p)
		if r := e.browser().providerSignIn("google"); r.status != http.StatusForbidden || !strings.Contains(r.body, "not verified") {
			t.Fatalf("unverified Google address: %d %.300s", r.status, r.body)
		}
		u := githubUser(t, newAddress("unverified"))
		u.Emails[1].Verified = false // only the noreply address is verified, and it is not primary
		shared.github.SignInAs(u)
		if r := e.browser().providerSignIn("github"); r.status != http.StatusForbidden {
			t.Fatalf("unverified GitHub primary: %d %.300s", r.status, r.body)
		}
	})

	t.Run("a refused provider sign-in shows why", func(t *testing.T) {
		shared.google.SignInAs(idptest.Person{})
		if r := e.browser().providerSignIn("google"); r.status != http.StatusBadRequest || !strings.Contains(r.body, "canceled") {
			t.Fatalf("access denied: %d %.300s", r.status, r.body)
		}
	})

	t.Run("the same address is never linked automatically", func(t *testing.T) {
		shared.google.SignInAs(googlePerson(otto)) // a different person claiming otto's address
		if r := e.browser().providerSignIn("google"); r.status != http.StatusConflict {
			t.Fatalf("Google sign-in with another account's address: %d %.300s", r.status, r.body)
		}
		if n := e.count("SELECT count(*) FROM user_identities i JOIN users u ON u.id = i.user_id WHERE u.email = $1", otto); n != 1 {
			t.Fatal("a second identity was attached to the account by email")
		}
	})
}

func TestLinkAndUnlinkSignInMethods(t *testing.T) {
	e := startEnv(t)
	jo := newAddress("jo")
	b := e.browser()
	b.newPasswordUser(jo)
	info := b.signInInfo()
	if !slices.Equal(info.methods(), []string{"password"}) || len(info.Providers) != 3 || !info.RecentSignIn {
		t.Fatalf("sign-in info = %+v", info)
	}

	// Jo links a Google account with another (personal) address.
	personal := googlePerson("jo.personal-" + strings.ToLower(rand.Text()[:6]) + "@gmail.test")
	shared.google.SignInAs(personal)
	if r := b.link("google"); r.url.Path != "/account" || r.url.Query().Get("linked") != "google" {
		t.Fatalf("link Google: %d at %s: %.300s", r.status, r.url, r.body)
	}
	info = b.signInInfo()
	if !slices.Equal(info.methods(), []string{"google", "password"}) {
		t.Fatalf("methods after linking = %v", info.methods())
	}
	var googleID string
	for _, m := range info.Methods {
		if m.Method == "google" {
			googleID = m.ID
		}
	}
	// Signing in with Google now reaches Jo's account; the address stays Jo's.
	other := e.browser()
	if r := other.providerSignIn("google"); !landedOnDashboard(r) {
		t.Fatalf("Google sign-in after linking: %d %.300s", r.status, r.body)
	}
	if me := other.me(); me.User.Email != jo || me.SignInMethod != "google" {
		t.Fatalf("me = %+v", me)
	}

	t.Run("an identity belongs to one account", func(t *testing.T) {
		kim := e.browser()
		kim.newPasswordUser(newAddress("kim"))
		if r := kim.link("google"); r.status != http.StatusConflict || !strings.Contains(r.body, "another account") {
			t.Fatalf("linking Jo's Google account to Kim: %d %.300s", r.status, r.body)
		}
	})

	t.Run("linking needs the CSRF token", func(t *testing.T) {
		if r := b.api(http.MethodPost, "/api/v1/me/sign-in/link/github", nil, map[string]string{"Origin": e.base}); r.status != http.StatusForbidden {
			t.Fatalf("link without CSRF: %d", r.status)
		}
	})

	t.Run("a link callback in another account's browser does not link", func(t *testing.T) {
		r := b.write(http.MethodPost, "/api/v1/me/sign-in/link/github", nil)
		mustStatus(t, r, http.StatusOK, "start link")
		var start struct {
			RedirectURL string `json:"redirect_url"`
		}
		r.json(t, &start)
		// Someone else's browser finishes it: it has no matching flow.
		victim := e.browser()
		victim.newPasswordUser(newAddress("vic"))
		shared.github.SignInAs(githubUser(t, newAddress("attacker")))
		if res := victim.get(start.RedirectURL); res.status != http.StatusBadRequest || !strings.Contains(res.body, "expired") {
			t.Fatalf("foreign callback: %d %.300s", res.status, res.body)
		}
		if n := e.count("SELECT count(*) FROM user_identities WHERE method = 'github'"); n != 0 {
			t.Fatal("a GitHub account was linked")
		}
	})

	t.Run("changes need a recent sign-in", func(t *testing.T) {
		e.exec("UPDATE sessions SET created_at = now() - interval '11 minutes'")
		if r := b.write(http.MethodDelete, "/api/v1/me/sign-in/methods/"+googleID, nil); r.status != http.StatusForbidden || r.errorCode(t) != "recent_sign_in_required" {
			t.Fatalf("unlink with a stale session: %d %s", r.status, r.body)
		}
		if r := b.link("github"); r.status != http.StatusForbidden || r.errorCode(t) != "recent_sign_in_required" {
			t.Fatalf("link with a stale session: %d %s", r.status, r.body)
		}
		if r := b.passwordSignIn(jo, testPassword); !landedOnDashboard(r) {
			t.Fatal("signing in again failed")
		}
	})

	t.Run("unlinking keeps at least one method", func(t *testing.T) {
		mustStatus(t, b.write(http.MethodDelete, "/api/v1/me/sign-in/methods/"+googleID, nil), http.StatusNoContent, "unlink Google")
		if r := e.browser().providerSignIn("google"); landedOnDashboard(r) {
			t.Fatal("the unlinked Google account still signs in to Jo's account")
		}
		// The session Google opened ends with it; the caller's stays.
		if r := other.api(http.MethodGet, "/api/v1/me", nil, nil); r.status != http.StatusUnauthorized {
			t.Fatalf("a session opened with the unlinked Google account still works: %d", r.status)
		}
		if me := b.me(); me.User.Email != jo {
			t.Fatalf("the caller's own session ended: %+v", me)
		}
		if r := b.write(http.MethodDelete, "/api/v1/me/password", nil); r.status != http.StatusConflict || r.errorCode(t) != "last_sign_in_method" {
			t.Fatalf("removed the last method: %d %s", r.status, r.body)
		}
	})

	t.Run("a provider account can add and remove a password", func(t *testing.T) {
		lee := newAddress("lee")
		shared.github.SignInAs(githubUser(t, lee))
		g := e.browser()
		g.providerSignIn("github")
		info := g.signInInfo()
		if len(info.Methods) != 1 {
			t.Fatalf("methods = %+v", info.Methods)
		}
		if r := g.write(http.MethodDelete, "/api/v1/me/sign-in/methods/"+info.Methods[0].ID, nil); r.status != http.StatusConflict || r.errorCode(t) != "last_sign_in_method" {
			t.Fatalf("unlinked the only method: %d %s", r.status, r.body)
		}
		mustStatus(t, g.write(http.MethodPost, "/api/v1/me/password", map[string]string{"password": testPassword}), http.StatusNoContent, "add password")
		if r := g.write(http.MethodPost, "/api/v1/me/password", map[string]string{"password": testPassword}); r.status != http.StatusConflict {
			t.Fatalf("second password: %d", r.status)
		}
		withPassword := e.browser()
		if r := withPassword.passwordSignIn(lee, testPassword); !landedOnDashboard(r) {
			t.Fatalf("the added password does not sign in: %d", r.status)
		}
		// A reset link from before the removal must not bring the password back.
		e.browser().postForm("/forgot", url.Values{"email": {lee}}, false)
		reset := mailLink(t, shared.mailpit.WaitFor(t, lee, "Reset your Nook password").Text, "/reset?token=")
		mustStatus(t, g.write(http.MethodDelete, "/api/v1/me/password", nil), http.StatusNoContent, "remove password")
		if r := withPassword.api(http.MethodGet, "/api/v1/me", nil, nil); r.status != http.StatusUnauthorized {
			t.Fatalf("a session opened with the removed password still works: %d", r.status)
		}
		if r := e.browser().get(reset); r.status != http.StatusBadRequest {
			t.Fatalf("a reset link works after the password was removed: %d", r.status)
		}
		if r := e.browser().passwordSignIn(lee, testPassword); r.status != http.StatusUnauthorized {
			t.Fatalf("the removed password still signs in: %d", r.status)
		}
	})

	t.Run("an unknown method ID is not found", func(t *testing.T) {
		if r := b.write(http.MethodDelete, "/api/v1/me/sign-in/methods/"+googleID, nil); r.status != http.StatusNotFound {
			t.Fatalf("unlinking twice: %d", r.status)
		}
	})

	got := e.auditActions()
	for _, want := range []string{"auth.identity_link", "auth.identity_unlink", "auth.password_set", "auth.password_remove"} {
		if !slices.Contains(got, want) {
			t.Errorf("audit lacks %s: %v", want, got)
		}
	}
}

// TestAccountsCannotTouchOthersMethods: a method ID of another account is
// not found (never forbidden), as for every tenant-scoped resource.
func TestAccountsCannotTouchOthersMethods(t *testing.T) {
	e := startEnv(t)
	shared.google.SignInAs(googlePerson(newAddress("mo")))
	mo := e.browser()
	mo.providerSignIn("google")
	moMethod := mo.signInInfo().Methods[0].ID
	mo.write(http.MethodPost, "/api/v1/me/password", map[string]string{"password": testPassword})

	nell := e.browser()
	nell.newPasswordUser(newAddress("nell"))
	if r := nell.write(http.MethodDelete, "/api/v1/me/sign-in/methods/"+moMethod, nil); r.status != http.StatusNotFound {
		t.Fatalf("unlinking another account's method: %d %s", r.status, r.body)
	}
	if !slices.Contains(mo.signInInfo().methods(), "google") {
		t.Fatal("another account's method was removed")
	}
}

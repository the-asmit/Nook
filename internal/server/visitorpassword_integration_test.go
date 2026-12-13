//go:build integration

package server

import (
	"html"
	"net/http"
	"net/url"
	"regexp"
	"strconv"
	"strings"
	"testing"
	"time"
)

// visitorNext is the hidden "next" field of the auth host's sign-in form.
var visitorNext = regexp.MustCompile(`name="next" value="([^"]+)"`)

// postAuthForm submits a form on the auth host, from the auth host.
func (v *appVisitor) postAuthForm(authOrigin, path string, values url.Values) response {
	v.t.Helper()
	req := newRequest(v.t, http.MethodPost, authOrigin+path, strings.NewReader(values.Encode()))
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.Header.Set("Origin", authOrigin)
	return send(v.t, v.c, req)
}

// testVisitorPassword: a workspace member whose Nook account has a
// password and two-factor opens the app and signs in on the auth host with
// them; a wrong password gets the form back.
func testVisitorPassword(t *testing.T, r *runtimeEnv, owner user, appOrigin string) {
	t.Helper()
	authOrigin := "http://auth.apps.localhost:" + strconv.Itoa(shared.gatewayPort)
	quinn := newAddress("quinn")
	expectStatus(t, r.as(owner, http.MethodPost, "/api/v1/workspaces/acme/invitations", map[string]string{"email": quinn, "role": "member"}), 201, "invite")
	nook := r.browser()
	nook.newPasswordUser(quinn)
	authApp, _ := nook.enableTwoFactor()

	v := newVisitor(t)
	page := v.get(appOrigin + "/headers")
	m := visitorNext.FindStringSubmatch(page.body)
	if page.url.Scheme+"://"+page.url.Host != authOrigin || m == nil || !strings.Contains(page.body, "Continue with single sign-on") {
		t.Fatalf("no sign-in choice on the auth host: %s %.300s", page.url, page.body)
	}
	next := html.UnescapeString(m[1])
	if res := v.postAuthForm(authOrigin, "/signin", url.Values{"email": {quinn}, "password": {"not the password at all"}, "next": {next}}); res.status != http.StatusUnauthorized {
		t.Fatalf("wrong password: %d", res.status)
	}
	res := v.postAuthForm(authOrigin, "/signin", url.Values{"email": {quinn}, "password": {testPassword}, "next": {next}})
	if res.url.Path != "/two-factor" || res.status != http.StatusOK {
		t.Fatalf("after the password: %d at %s", res.status, res.url)
	}
	if v.cookie(authOrigin, "nook_visitor_auth") != "" {
		t.Fatal("an auth-host session before the second factor")
	}
	res = v.postAuthForm(authOrigin, "/two-factor", url.Values{"code": {authApp.code()}})
	if res.url.String() != appOrigin+"/headers" {
		t.Fatalf("after the second factor: %d at %s: %.300s", res.status, res.url, res.body)
	}
	if s := parseSeen(t, res); s.header("X-Nook-Email") != quinn {
		t.Fatalf("X-Nook-Email = %q", s.header("X-Nook-Email"))
	}

	// Changing the password ends the app sessions it made.
	mustStatus(t, nook.write(http.MethodPut, "/api/v1/me/password", map[string]string{"current": testPassword, "new": "fresh orchard ladder 6620"}),
		http.StatusNoContent, "change password")
	// Within the gateway's access cache window.
	eventually(t, 10*time.Second, "the app session to end", func() bool {
		return v.noFollow(appOrigin+"/headers", nil).status == http.StatusFound
	})
}

// TestAuthHostGoesStraightToTheOnlyProvider: with one provider and no
// passwords there is nothing to choose, so visitors go straight to it.
func TestAuthHostGoesStraightToTheOnlyProvider(t *testing.T) {
	e := startEnvWith(t, map[string]string{"NOOK_AUTH_METHODS": "oidc"})
	owner := e.newUser("sol@nook.test")
	expectStatus(t, e.as(owner, http.MethodPost, "/api/v1/workspaces", map[string]string{"name": "Acme", "slug": "acme"}), http.StatusCreated, "create workspace")
	expectStatus(t, e.as(owner, http.MethodPost, appsURL("acme"), map[string]any{"slug": "tool", "port": 8080}), http.StatusCreated, "create app")
	e.startGateway(nil)
	authOrigin := "http://auth.apps.localhost:" + strconv.Itoa(shared.gatewayPort)
	start := "/start?" + url.Values{"app": {"tool--acme.apps.localhost"}, "return": {"/"}}.Encode()
	res := newVisitor(t).noFollow(authOrigin+start, nil)
	want := "/login/oidc?" + url.Values{"next": {start}}.Encode()
	if res.status != http.StatusFound || res.header.Get("Location") != want {
		t.Fatalf("%d Location %q, want %q", res.status, res.header.Get("Location"), want)
	}
	if page := e.browser().get("/signin"); strings.Contains(page.body, `name="password"`) || strings.Contains(page.body, "Google") {
		t.Fatal("the sign-in page offers methods that are off")
	}
}

package identity

import (
	"context"
	"errors"
	"net/http"
	"net/url"
	"testing"
	"time"

	"golang.org/x/oauth2"

	"github.com/the-asmit/nook/internal/identity/idptest"
	"github.com/the-asmit/nook/internal/platform/config"
)

const testCallback = "https://nook.example.test/auth/callback/x"

// authorize follows the connector's authorization URL to the fake and
// returns the code it sends back (or the error parameter).
func authorize(t *testing.T, c Connector, state, nonce, verifier string) (code, errParam string) {
	t.Helper()
	target, err := c.AuthCodeURL(context.Background(), state, nonce, verifier)
	if err != nil {
		t.Fatal(err)
	}
	client := &http.Client{CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	req, _ := http.NewRequestWithContext(context.Background(), http.MethodGet, target, http.NoBody)
	resp, err := client.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	_ = resp.Body.Close()
	back, err := url.Parse(resp.Header.Get("Location"))
	if err != nil || resp.StatusCode != http.StatusFound {
		t.Fatalf("authorize: %d %v", resp.StatusCode, err)
	}
	if back.Query().Get("state") != state {
		t.Fatalf("state %q came back as %q", state, back.Query().Get("state"))
	}
	return back.Query().Get("code"), back.Query().Get("error")
}

// TestGoogleConnector: an OIDC sign-in returns the verified identity under
// Google's method; a reused code, a wrong PKCE verifier and a token minted
// for another sign-in attempt (nonce) are refused.
func TestGoogleConnector(t *testing.T) {
	fake, err := idptest.NewOIDC(idptest.Client{ID: "google-id", Secret: "google-secret", RedirectURIs: []string{testCallback}})
	if err != nil {
		t.Fatal(err)
	}
	defer fake.Close()
	cfg := &Config{HTTPTimeout: 5 * time.Second,
		Google: GoogleConfig{ClientID: "google-id", ClientSecret: config.NewSecret("google-secret"), IssuerURL: fake.Issuer()}}
	c := NewProvider(MethodGoogle, "Google", &OIDCSettings{IssuerURL: cfg.Google.IssuerURL, ClientID: cfg.Google.ClientID,
		ClientSecret: cfg.Google.ClientSecret, Scopes: []string{"openid", "email"}, Timeout: cfg.HTTPTimeout}, testCallback)
	fake.SignInAs(idptest.Person{Subject: "1077", Email: "ada@example.com", EmailVerified: true, Name: "Ada"})

	verifier := oauth2.GenerateVerifier()
	code, _ := authorize(t, c, "s1", "n1", verifier)
	id, err := c.Exchange(context.Background(), code, verifier, "n1")
	if err != nil {
		t.Fatal(err)
	}
	if id.Method != MethodGoogle || id.Issuer != fake.Issuer() || id.Subject != "1077" || id.Email != "ada@example.com" || !id.EmailVerified || id.Name != "Ada" {
		t.Fatalf("identity %+v", id)
	}
	if _, err := c.Exchange(context.Background(), code, verifier, "n1"); err == nil {
		t.Error("a code was redeemed twice")
	}
	code, _ = authorize(t, c, "s2", "n2", verifier)
	if _, err := c.Exchange(context.Background(), code, oauth2.GenerateVerifier(), "n2"); err == nil {
		t.Error("a wrong PKCE verifier was accepted")
	}
	code, _ = authorize(t, c, "s3", "n3", verifier)
	if _, err := c.Exchange(context.Background(), code, verifier, "another-attempt"); !errors.Is(err, ErrNonceMismatch) {
		t.Errorf("nonce of another attempt: %v", err)
	}
	fake.SignInAs(idptest.Person{})
	if _, errParam := authorize(t, c, "s4", "n4", verifier); errParam != "access_denied" {
		t.Errorf("refused sign-in came back with error %q", errParam)
	}
}

// TestGitHubConnector: GitHub's identity is the numeric user ID, the
// email only the verified primary address, the name the login when unset.
func TestGitHubConnector(t *testing.T) {
	fake := idptest.NewGitHub(idptest.Client{ID: "gh-id", Secret: "gh-secret", RedirectURIs: []string{testCallback}})
	defer fake.Close()
	c := NewGitHub(&GitHubConfig{ClientID: "gh-id", ClientSecret: config.NewSecret("gh-secret"), URL: fake.URL, APIURL: fake.URL}, 5*time.Second, testCallback)
	signIn := func(user idptest.GitHubUser) (Identity, error) {
		t.Helper()
		fake.SignInAs(user)
		verifier := oauth2.GenerateVerifier()
		code, _ := authorize(t, c, "s", "", verifier)
		return c.Exchange(context.Background(), code, verifier, "")
	}

	id, err := signIn(idptest.GitHubUser{ID: 583231, Login: "octocat", Name: "The Octocat", Emails: []idptest.GitHubEmail{
		{Email: "work@example.com", Verified: true},
		{Email: "octo@example.com", Primary: true, Verified: true},
	}})
	if err != nil {
		t.Fatal(err)
	}
	if id.Method != MethodGitHub || id.Issuer != fake.URL || id.Subject != "583231" || id.Email != "octo@example.com" || !id.EmailVerified || id.Name != "The Octocat" {
		t.Fatalf("identity %+v", id)
	}

	id, err = signIn(idptest.GitHubUser{ID: 7, Login: "newbie", Emails: []idptest.GitHubEmail{
		{Email: "newbie@example.com", Primary: true},
		{Email: "verified-other@example.com", Verified: true},
	}})
	if err != nil {
		t.Fatal(err)
	}
	if id.Email != "newbie@example.com" || id.EmailVerified || id.Name != "newbie" {
		t.Fatalf("an unverified primary address must not count (and a verified secondary one is not used): %+v", id)
	}

	verifier := oauth2.GenerateVerifier()
	if _, err := c.Exchange(context.Background(), "not-a-code", verifier, ""); err == nil {
		t.Error("an unknown code was accepted")
	}
}

// TestUnreachableProvidersAreTold: a provider that does not answer is
// "unavailable", not "could not verify".
func TestUnreachableProvidersAreTold(t *testing.T) {
	fake := idptest.NewGitHub(idptest.Client{ID: "id", Secret: "s", RedirectURIs: []string{testCallback}})
	base := fake.URL
	fake.Close()
	gh := NewGitHub(&GitHubConfig{ClientID: "id", ClientSecret: config.NewSecret("s"), URL: base, APIURL: base}, time.Second, testCallback)
	_, err := gh.Exchange(context.Background(), "code", "verifier", "")
	if err == nil || !Unreachable(err) {
		t.Fatalf("closed provider: %v, unreachable %v", err, Unreachable(err))
	}
	if Unreachable(ErrNonceMismatch) {
		t.Fatal("a verification failure counted as unreachable")
	}
}

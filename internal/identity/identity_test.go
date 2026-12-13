package identity

import (
	"encoding/json"
	"errors"
	"net/url"
	"strings"
	"testing"
	"time"

	"github.com/coreos/go-oidc/v3/oidc"

	"github.com/the-asmit/nook/internal/platform/config"
)

func validConfig() Config {
	return Config{
		Methods: []string{MethodOIDC},
		OIDC: OIDCConfig{
			IssuerURL: "https://idp.example.com", ClientID: "id", ClientSecret: config.NewSecret("s"),
			Scopes: []string{"openid", "email", "profile"}, ProviderName: "Acme SSO",
		},
		Google:      GoogleConfig{IssuerURL: "https://accounts.google.com"},
		GitHub:      GitHubConfig{URL: "https://github.com", APIURL: "https://api.github.com"},
		HTTPTimeout: 10 * time.Second, AllowedEmailDomains: []string{"example.com"},
	}
}

func TestConfigValidate(t *testing.T) {
	c := validConfig()
	if err := c.Validate(); err != nil {
		t.Fatal(err)
	}
	cases := map[string]func(*Config){
		"issuer not url":      func(c *Config) { c.OIDC.IssuerURL = "accounts.google.com" },
		"issuer credentials":  func(c *Config) { c.OIDC.IssuerURL = "https://u:p@idp.example.com" },
		"oidc without secret": func(c *Config) { c.OIDC.ClientSecret = config.NewSecret("") },
		"missing openid":      func(c *Config) { c.OIDC.Scopes = []string{"email"} },
		"upper-case domain":   func(c *Config) { c.AllowedEmailDomains = []string{"Example.com"} },
		"ip as domain":        func(c *Config) { c.AllowedEmailDomains = []string{"10.0.0.1"} },
		"bad bootstrap":       func(c *Config) { c.BootstrapAdminEmails = []string{"not-an-email"} },
		"nobody admitted":     func(c *Config) { c.AllowedEmailDomains = nil },
		"redirect with query": func(c *Config) { c.OIDC.RedirectURL = "https://nook.example.com/auth/callback?x=1" },
		"no methods":          func(c *Config) { c.Methods = nil },
		"unknown method":      func(c *Config) { c.Methods = []string{"saml"} },
		"method twice":        func(c *Config) { c.Methods = []string{MethodOIDC, MethodOIDC} },
		"google without id":   func(c *Config) { c.Methods = []string{MethodGoogle} },
		"github without id":   func(c *Config) { c.Methods = []string{MethodGitHub} },
		"github bad api url": func(c *Config) {
			c.Methods = []string{MethodGitHub}
			c.GitHub.ClientID, c.GitHub.ClientSecret, c.GitHub.APIURL = "id", config.NewSecret("s"), "api.github.com"
		},
	}
	for name, mutate := range cases {
		cfg := validConfig()
		mutate(&cfg)
		if err := cfg.Validate(); err == nil {
			t.Errorf("%s: accepted", name)
		}
	}
	// A disabled method needs no settings; password needs none here (mail is
	// checked by the server's configuration).
	c = validConfig()
	c.Methods = []string{MethodPassword}
	c.OIDC = OIDCConfig{}
	if err := c.Validate(); err != nil {
		t.Errorf("password only: %v", err)
	}
}

func TestRedirectURLs(t *testing.T) {
	c := validConfig()
	pub := &url.URL{Scheme: "https", Host: "nook.example.com"}
	for method, want := range map[string]string{
		MethodOIDC: "https://nook.example.com/auth/callback", MethodGoogle: "https://nook.example.com/auth/callback/google",
		MethodGitHub: "https://nook.example.com/auth/callback/github",
	} {
		if got := c.RedirectURL(pub, method); got != want {
			t.Errorf("%s: redirect %q, want %q", method, got, want)
		}
	}
	c.OIDC.RedirectURL = "https://nook.example.com/custom"
	if got := c.RedirectURL(pub, MethodOIDC); got != c.OIDC.RedirectURL {
		t.Errorf("explicit redirect = %q", got)
	}
	if VisitorCallbackPath(MethodOIDC) != "/callback" || VisitorCallbackPath(MethodGitHub) != "/callback/github" {
		t.Errorf("visitor callbacks %q %q", VisitorCallbackPath(MethodOIDC), VisitorCallbackPath(MethodGitHub))
	}
	c.Methods = []string{MethodGitHub, MethodPassword, MethodOIDC, MethodGoogle}
	if got := c.External(); strings.Join(got, ",") != "google,github,oidc" {
		t.Errorf("external methods %v", got)
	}
	if urls := c.ProviderURLs(); len(urls) != 4 || urls["NOOK_GITHUB_API_URL"] != "https://api.github.com" {
		t.Errorf("provider URLs %v", urls)
	}
}

func TestPolicy(t *testing.T) {
	p := NewPolicy(&Config{AllowedEmailDomains: []string{"example.com"}, BootstrapAdminEmails: []string{"Boss@Other.org"}})
	if !p.DomainAllowed("a@EXAMPLE.com") || p.DomainAllowed("a@sub.example.com") || p.DomainAllowed("a@example.com.evil") {
		t.Error("domain matching must be exact and case-insensitive")
	}
	if !p.IsBootstrapAdmin("boss@other.org") || p.IsBootstrapAdmin("boss@example.com") {
		t.Error("bootstrap matching wrong")
	}
	if p.DomainAllowed("no-at-sign") {
		t.Error("malformed email allowed")
	}
}

func TestParseVerified(t *testing.T) {
	cases := map[string]bool{`true`: true, `"true"`: true, `"TRUE"`: true, `false`: false, `"false"`: false, `null`: false, ``: false, `1`: false}
	for raw, want := range cases {
		if got := parseVerified(json.RawMessage(raw)); got != want {
			t.Errorf("parseVerified(%s) = %v, want %v", raw, got, want)
		}
	}
}

func TestNonceMismatchIsRejected(t *testing.T) {
	for _, tc := range []struct{ token, expected string }{
		{"nonce-from-another-attempt", "our-nonce"},
		{"", "our-nonce"},
		{"x", ""},
	} {
		_, err := identityFromToken(&oidc.IDToken{Nonce: tc.token}, tc.expected)
		if !errors.Is(err, ErrNonceMismatch) {
			t.Errorf("token nonce %q vs %q: err = %v, want ErrNonceMismatch", tc.token, tc.expected, err)
		}
	}
}

func TestTruncateRunesAndDomain(t *testing.T) {
	if truncateRunes("héllo", 2) != "hé" || truncateRunes("ab", 5) != "ab" {
		t.Error("truncateRunes wrong")
	}
	if emailDomain("A@Example.COM") != "example.com" || emailDomain("none") != "" {
		t.Error("emailDomain wrong")
	}
	if !strings.HasPrefix(ErrNotInvited.Error(), "this email") {
		t.Error("error text changed")
	}
}

// Package identity signs people in and decides who may have an account:
// the sign-in methods (an OpenID Connect provider, Google, GitHub, email
// and password with optional two-factor), sign-in flow state, the
// allowed-domain / invitation / open sign-up policy, first-login
// provisioning, linking methods to an account, and user administration.
package identity

import (
	"errors"
	"fmt"
	"net"
	"net/url"
	"slices"
	"strings"
	"time"

	"github.com/the-asmit/nook/internal/platform/config"
)

// Sign-in methods an operator can enable (NOOK_AUTH_METHODS).
const (
	MethodPassword = "password"
	MethodGoogle   = "google"
	MethodGitHub   = "github"
	MethodOIDC     = "oidc"
)

// externalMethods sign in through a provider, in the order sign-in pages
// show them.
var externalMethods = []string{MethodGoogle, MethodGitHub, MethodOIDC}

// CallbackPath is where the generic OIDC provider sends the browser back;
// the other providers use CallbackPath + "/" + method.
const CallbackPath = "/auth/callback"

// Config configures the sign-in methods and the sign-in policy.
type Config struct {
	// Methods are the enabled sign-in methods.
	Methods []string `env:"NOOK_AUTH_METHODS" envSeparator:"," envDefault:"oidc"`
	OIDC    OIDCConfig
	Google  GoogleConfig
	GitHub  GitHubConfig
	// HTTPTimeout bounds every request to an identity provider.
	HTTPTimeout time.Duration `env:"NOOK_OIDC_HTTP_TIMEOUT" envDefault:"10s"`
	// AllowedEmailDomains are the email domains (exact match) whose people
	// may create accounts without an invitation.
	AllowedEmailDomains []string `env:"NOOK_ALLOWED_EMAIL_DOMAINS" envSeparator:","`
	// BootstrapAdminEmails are addresses that may always sign in and become
	// instance admins.
	BootstrapAdminEmails []string `env:"NOOK_BOOTSTRAP_ADMIN_EMAILS" envSeparator:","`
}

// OIDCConfig is the generic OpenID Connect provider (Dex in development,
// a company identity provider in production).
type OIDCConfig struct {
	// IssuerURL is the provider's issuer.
	IssuerURL string `env:"NOOK_OIDC_ISSUER_URL"`
	// ClientID is the OAuth client ID Nook is registered under at the provider.
	ClientID string `env:"NOOK_OIDC_CLIENT_ID"`
	// ClientSecret is that client's secret.
	ClientSecret config.Secret `env:"NOOK_OIDC_CLIENT_SECRET"`
	// RedirectURL must be registered with the provider. Default:
	// NOOK_PUBLIC_URL + /auth/callback.
	RedirectURL string `env:"NOOK_OIDC_REDIRECT_URL"`
	// Scopes are the scopes requested; openid and email are mandatory.
	Scopes []string `env:"NOOK_OIDC_SCOPES" envSeparator:"," envDefault:"openid,email,profile"`
	// ProviderName is shown on the sign-in button ("Continue with Acme SSO").
	ProviderName string `env:"NOOK_OIDC_PROVIDER_NAME" envDefault:"single sign-on"`
}

// GoogleConfig is sign-in with Google (OpenID Connect).
type GoogleConfig struct {
	// ClientID is the client ID of a "Web application" OAuth client in the
	// Google Cloud console. Its redirect URIs are
	// NOOK_PUBLIC_URL/auth/callback/google and, for app visitors,
	// https://auth.<apps domain>/callback/google.
	ClientID string `env:"NOOK_GOOGLE_CLIENT_ID"`
	// ClientSecret is that client's secret.
	ClientSecret config.Secret `env:"NOOK_GOOGLE_CLIENT_SECRET"`
	// IssuerURL is Google's OpenID Connect issuer; leave it unchanged.
	IssuerURL string `env:"NOOK_GOOGLE_ISSUER_URL" envDefault:"https://accounts.google.com"`
}

// GitHubConfig is sign-in with GitHub (plain OAuth 2: the numeric user ID
// is the subject, and only a verified primary email counts).
type GitHubConfig struct {
	// ClientID is the GitHub App's client ID. Its callback URLs are
	// NOOK_PUBLIC_URL/auth/callback/github and, for app visitors,
	// https://auth.<apps domain>/callback/github.
	ClientID string `env:"NOOK_GITHUB_CLIENT_ID"`
	// ClientSecret is the GitHub App's client secret.
	ClientSecret config.Secret `env:"NOOK_GITHUB_CLIENT_SECRET"`
	// URL serves GitHub's authorization pages; change it, with
	// NOOK_GITHUB_API_URL, for GitHub Enterprise Server.
	URL string `env:"NOOK_GITHUB_URL" envDefault:"https://github.com"`
	// APIURL is GitHub's REST API.
	APIURL string `env:"NOOK_GITHUB_API_URL" envDefault:"https://api.github.com"`
}

// Enabled reports whether method is on.
func (c *Config) Enabled(method string) bool { return slices.Contains(c.Methods, method) }

// External returns the enabled provider methods in display order.
func (c *Config) External() []string {
	var out []string
	for _, m := range externalMethods {
		if c.Enabled(m) {
			out = append(out, m)
		}
	}
	return out
}

// Validate checks the methods, each enabled provider's settings and the
// policy lists.
func (c *Config) Validate() error {
	var errs []error
	seen := map[string]bool{}
	for _, m := range c.Methods {
		switch {
		case m != MethodPassword && !slices.Contains(externalMethods, m):
			errs = append(errs, fmt.Errorf("NOOK_AUTH_METHODS: unknown method %q (use password, google, github, oidc)", m))
		case seen[m]:
			errs = append(errs, fmt.Errorf("NOOK_AUTH_METHODS: %q listed twice", m))
		}
		seen[m] = true
	}
	if len(c.Methods) == 0 {
		errs = append(errs, errors.New("NOOK_AUTH_METHODS: enable at least one sign-in method"))
	}
	if c.Enabled(MethodOIDC) {
		errs = append(errs, c.OIDC.validate())
	}
	if c.Enabled(MethodGoogle) {
		errs = append(errs, required("NOOK_GOOGLE_CLIENT_ID", c.Google.ClientID), required("NOOK_GOOGLE_CLIENT_SECRET", c.Google.ClientSecret.Reveal()),
			checkURL("NOOK_GOOGLE_ISSUER_URL", c.Google.IssuerURL))
	}
	if c.Enabled(MethodGitHub) {
		errs = append(errs, required("NOOK_GITHUB_CLIENT_ID", c.GitHub.ClientID), required("NOOK_GITHUB_CLIENT_SECRET", c.GitHub.ClientSecret.Reveal()),
			checkURL("NOOK_GITHUB_URL", c.GitHub.URL), checkURL("NOOK_GITHUB_API_URL", c.GitHub.APIURL))
	}
	errs = append(errs, config.CheckDuration("NOOK_OIDC_HTTP_TIMEOUT", c.HTTPTimeout, time.Second, time.Minute))
	for _, d := range c.AllowedEmailDomains {
		if !validDomain(d) {
			errs = append(errs, fmt.Errorf("NOOK_ALLOWED_EMAIL_DOMAINS: %q is not a lower-case domain name", d))
		}
	}
	for _, e := range c.BootstrapAdminEmails {
		if _, domain, ok := strings.Cut(e, "@"); !ok || !validDomain(strings.ToLower(domain)) {
			errs = append(errs, fmt.Errorf("NOOK_BOOTSTRAP_ADMIN_EMAILS: %q is not an email address", e))
		}
	}
	if len(c.AllowedEmailDomains) == 0 && len(c.BootstrapAdminEmails) == 0 {
		// Nobody could ever sign in, and so nobody could invite anyone or
		// open sign-up.
		errs = append(errs, errors.New("set NOOK_ALLOWED_EMAIL_DOMAINS or NOOK_BOOTSTRAP_ADMIN_EMAILS (or both)"))
	}
	return errors.Join(errs...)
}

func (c *OIDCConfig) validate() error {
	errs := []error{
		checkURL("NOOK_OIDC_ISSUER_URL", c.IssuerURL), required("NOOK_OIDC_CLIENT_ID", c.ClientID),
		required("NOOK_OIDC_CLIENT_SECRET", c.ClientSecret.Reveal()),
	}
	if c.RedirectURL != "" {
		errs = append(errs, checkURL("NOOK_OIDC_REDIRECT_URL", c.RedirectURL))
	}
	if len(c.ClientID) > 512 {
		errs = append(errs, errors.New("NOOK_OIDC_CLIENT_ID: longer than 512 characters"))
	}
	if !slices.Contains(c.Scopes, "openid") || !slices.Contains(c.Scopes, "email") {
		errs = append(errs, errors.New(`NOOK_OIDC_SCOPES: must include "openid" and "email"`))
	}
	if n := len(c.ProviderName); n == 0 || n > 60 {
		errs = append(errs, errors.New("NOOK_OIDC_PROVIDER_NAME: must be 1 to 60 characters"))
	}
	return errors.Join(errs...)
}

// RedirectURL returns where method's provider sends the browser back to
// the control plane at publicURL.
func (c *Config) RedirectURL(publicURL *url.URL, method string) string {
	if method == MethodOIDC && c.OIDC.RedirectURL != "" {
		return c.OIDC.RedirectURL
	}
	return publicURL.Scheme + "://" + publicURL.Host + callbackPath(method)
}

// callbackPath is the control plane's callback for method (also the auth
// host's, without the /auth prefix).
func callbackPath(method string) string {
	if method == MethodOIDC {
		return CallbackPath
	}
	return CallbackPath + "/" + method
}

// VisitorCallbackPath is the auth host's callback for method.
func VisitorCallbackPath(method string) string {
	return strings.TrimPrefix(callbackPath(method), "/auth")
}

// ProviderURLs returns the enabled providers' URLs, which must all use
// HTTPS outside development.
func (c *Config) ProviderURLs() map[string]string {
	out := map[string]string{}
	if c.Enabled(MethodOIDC) {
		out["NOOK_OIDC_ISSUER_URL"] = c.OIDC.IssuerURL
	}
	if c.Enabled(MethodGoogle) {
		out["NOOK_GOOGLE_ISSUER_URL"] = c.Google.IssuerURL
	}
	if c.Enabled(MethodGitHub) {
		out["NOOK_GITHUB_URL"], out["NOOK_GITHUB_API_URL"] = c.GitHub.URL, c.GitHub.APIURL
	}
	return out
}

func required(name, value string) error {
	if strings.TrimSpace(value) == "" {
		return fmt.Errorf("%s: required by the sign-in methods in NOOK_AUTH_METHODS", name)
	}
	return nil
}

func checkURL(name, raw string) error {
	u, err := url.Parse(raw)
	if err != nil {
		return fmt.Errorf("%s: %w", name, config.RedactURLError(err))
	}
	if (u.Scheme != "https" && u.Scheme != "http") || u.Host == "" || u.User != nil || u.RawQuery != "" || u.Fragment != "" {
		return fmt.Errorf("%s: must be an http(s) URL with a host and no credentials, query or fragment", name)
	}
	return nil
}

func validDomain(d string) bool {
	if d == "" || len(d) > 253 || d != strings.ToLower(d) || net.ParseIP(d) != nil || !strings.Contains(d, ".") {
		return false
	}
	for label := range strings.SplitSeq(d, ".") {
		if label == "" || len(label) > 63 || strings.HasPrefix(label, "-") || strings.HasSuffix(label, "-") {
			return false
		}
		for _, r := range label {
			if (r < 'a' || r > 'z') && (r < '0' || r > '9') && r != '-' {
				return false
			}
		}
	}
	return true
}

package identity

import (
	"context"
	"net/url"
)

// Connector signs people in with one external provider through the
// authorization code flow. The caller keeps state, nonce and the PKCE
// verifier server-side (Flows) and checks state on the callback.
type Connector interface {
	// Method is the sign-in method (google, github, oidc).
	Method() string
	// Label names the provider on buttons ("Google").
	Label() string
	// Discover contacts the provider if it needs to (OIDC discovery).
	Discover(ctx context.Context) error
	// AuthCodeURL is where the browser goes to sign in.
	AuthCodeURL(ctx context.Context, state, nonce, verifier string) (string, error)
	// Exchange redeems the code and returns the verified identity.
	Exchange(ctx context.Context, code, verifier, nonce string) (Identity, error)
}

// Connectors are the enabled providers, by method, in display order.
type Connectors struct {
	list []Connector
}

// Get returns method's connector.
func (c *Connectors) Get(method string) (Connector, bool) {
	for _, x := range c.list {
		if x.Method() == method {
			return x, true
		}
	}
	return nil, false
}

// All returns every enabled provider in display order.
func (c *Connectors) All() []Connector { return c.list }

// NewConnectors builds the enabled providers with callbacks under base
// (the control plane's public URL, or the auth host with visitor true).
func NewConnectors(cfg *Config, base *url.URL, visitor bool) *Connectors {
	redirect := func(method string) string {
		if visitor {
			return base.Scheme + "://" + base.Host + VisitorCallbackPath(method)
		}
		return cfg.RedirectURL(base, method)
	}
	out := &Connectors{}
	for _, m := range cfg.External() {
		switch m {
		case MethodGoogle:
			out.list = append(out.list, NewProvider(m, "Google", &OIDCSettings{
				IssuerURL: cfg.Google.IssuerURL, ClientID: cfg.Google.ClientID, ClientSecret: cfg.Google.ClientSecret,
				Scopes: []string{"openid", "email", "profile"}, Timeout: cfg.HTTPTimeout,
			}, redirect(m)))
		case MethodGitHub:
			out.list = append(out.list, NewGitHub(&cfg.GitHub, cfg.HTTPTimeout, redirect(m)))
		case MethodOIDC:
			out.list = append(out.list, NewProvider(m, cfg.OIDC.ProviderName, &OIDCSettings{
				IssuerURL: cfg.OIDC.IssuerURL, ClientID: cfg.OIDC.ClientID, ClientSecret: cfg.OIDC.ClientSecret,
				Scopes: cfg.OIDC.Scopes, Timeout: cfg.HTTPTimeout,
			}, redirect(m)))
		}
	}
	return out
}

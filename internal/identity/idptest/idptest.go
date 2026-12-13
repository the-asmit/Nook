// Package idptest has fake identity providers for tests: an OpenID
// Connect provider that behaves like Google's, and GitHub's OAuth 2 and
// REST endpoints. Both approve sign-ins for whoever the test configures,
// check client credentials, redirect URIs and PKCE, and issue single-use
// codes, as the real providers do.
package idptest

import (
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"net/http"
	"net/url"
	"strconv"
	"sync"
)

// Client is the OAuth client the fakes accept.
type Client struct {
	ID, Secret string
	// RedirectURIs are the registered callbacks.
	RedirectURIs []string
}

// grant is an authorization code waiting to be redeemed.
type grant struct {
	redirectURI, challenge, nonce, account string
}

// codes issues and redeems single-use authorization codes.
type codes struct {
	mu     sync.Mutex
	next   int
	grants map[string]grant
}

func (c *codes) issue(g grant) string {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.grants == nil {
		c.grants = map[string]grant{}
	}
	c.next++
	code := "code-" + strconv.Itoa(c.next) + "-" + g.account
	c.grants[code] = g
	return code
}

func (c *codes) redeem(code string) (grant, bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	g, ok := c.grants[code]
	delete(c.grants, code)
	return g, ok
}

// authorize handles a browser arriving at the authorization endpoint: it
// checks the client and redirect URI, then sends the browser back with a
// code for account (the person the test signed in as), or with
// error=access_denied when account is "".
func authorize(w http.ResponseWriter, r *http.Request, client *Client, c *codes, account string) {
	q := r.URL.Query()
	redirect := q.Get("redirect_uri")
	if q.Get("client_id") != client.ID || !registered(client, redirect) || q.Get("response_type") != "code" {
		http.Error(w, "invalid client or redirect_uri", http.StatusBadRequest)
		return
	}
	back, err := url.Parse(redirect)
	if err != nil {
		http.Error(w, "invalid redirect_uri", http.StatusBadRequest)
		return
	}
	v := back.Query()
	v.Set("state", q.Get("state"))
	if account == "" {
		v.Set("error", "access_denied")
	} else {
		v.Set("code", c.issue(grant{redirectURI: redirect, challenge: q.Get("code_challenge"), nonce: q.Get("nonce"), account: account}))
	}
	back.RawQuery = v.Encode()
	http.Redirect(w, r, back.String(), http.StatusFound) //nolint:gosec // G710: back is one of the client's registered redirect URIs, checked above.
}

// redeemCode checks a token request (client credentials in the form or in
// basic auth, the redirect URI and the PKCE verifier) and returns its
// grant.
func redeemCode(r *http.Request, client *Client, c *codes) (grant, bool) {
	if err := r.ParseForm(); err != nil {
		return grant{}, false
	}
	id, secret, ok := r.BasicAuth()
	if !ok {
		id, secret = r.PostForm.Get("client_id"), r.PostForm.Get("client_secret")
	}
	if id != client.ID || subtle.ConstantTimeCompare([]byte(secret), []byte(client.Secret)) != 1 {
		return grant{}, false
	}
	g, ok := c.redeem(r.PostForm.Get("code"))
	if !ok || g.redirectURI != r.PostForm.Get("redirect_uri") {
		return grant{}, false
	}
	sum := sha256.Sum256([]byte(r.PostForm.Get("code_verifier")))
	if g.challenge == "" || base64.RawURLEncoding.EncodeToString(sum[:]) != g.challenge {
		return grant{}, false
	}
	return g, true
}

func registered(c *Client, uri string) bool {
	for _, u := range c.RedirectURIs {
		if u == uri {
			return true
		}
	}
	return false
}

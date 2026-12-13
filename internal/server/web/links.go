package web

import (
	"net/http"
	"net/url"
	"time"

	"github.com/gin-gonic/gin"
)

// Emailed links carry their token in the URL. The pages move it into a
// short-lived cookie and redirect to the bare path at once, so the token
// does not stay in the address bar, the history or a Referer.
const (
	verifyCookie = "nook_verify"
	resetCookie  = "nook_reset"
	// linkCookieTTL bounds how long an opened link's page can be reloaded;
	// the link's own expiry still applies.
	linkCookieTTL = 30 * time.Minute

	// signinEmailCookie carries a just-verified or just-reset address to the
	// sign-in page (prefilled there), without putting it in the URL.
	signinEmailCookie = "nook_signin_email"
	signinEmailTTL    = 10 * time.Minute

	// maxTokenField bounds a token from a URL or form.
	maxTokenField = 128
)

// linkToken returns the token of the emailed link this page was opened
// from. When the request still carries it in the URL, it stores it and
// redirects to path, answering the request itself (ok false).
func (h *Handlers) linkToken(c *gin.Context, cookie, path string) (token string, ok bool) {
	site := h.Auth.Site()
	if t := c.Query("token"); t != "" {
		if len(t) <= maxTokenField {
			site.SetCookie(c.Writer, cookie, t, time.Now().Add(linkCookieTTL))
		}
		c.Header("Cache-Control", "no-store")
		c.Redirect(http.StatusSeeOther, path)
		return "", false
	}
	t, _ := site.Cookie(c.Request, cookie)
	return t, true
}

// rememberEmail prefills email on the next sign-in page.
func (h *Handlers) rememberEmail(c *gin.Context, email string) {
	h.Auth.Site().SetCookie(c.Writer, signinEmailCookie, url.QueryEscape(email), time.Now().Add(signinEmailTTL))
}

// rememberedEmail returns (and forgets) the address rememberEmail kept.
func (h *Handlers) rememberedEmail(c *gin.Context) string {
	site := h.Auth.Site()
	v, ok := site.Cookie(c.Request, signinEmailCookie)
	if !ok {
		return ""
	}
	site.ClearCookie(c.Writer, signinEmailCookie)
	email, err := url.QueryUnescape(v)
	if err != nil || len(email) > maxEmailField {
		return ""
	}
	return email
}

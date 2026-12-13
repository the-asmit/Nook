package web

import (
	"bytes"
	"net/http"
	"net/url"

	"github.com/gin-gonic/gin"

	"github.com/the-asmit/nook/internal/auth"
)

// ThemeCookie remembers the theme a viewer picked (light or dark) so the
// server-rendered pages match the dashboard, which writes the same cookie
// (frontend/dashboard/src/lib/preferences.ts). A UI preference, not a
// secret: readable by the dashboard's scripts, never trusted for anything.
const ThemeCookie = "nook_theme"

// themeTTL is how long a picked theme is remembered: a year.
const themeTTL = 365 * 24 * 60 * 60

// setTheme switches the server-rendered pages' theme without a script: the
// theme link sets (or, for "system", clears) the cookie and goes back to
// the page it was clicked on.
func (h *Handlers) setTheme(c *gin.Context) {
	to := c.Query("to")
	if to != "light" && to != "dark" && to != "system" {
		h.message(c, http.StatusBadRequest, "Unknown theme", "Pick light, dark or system.", false)
		return
	}
	value, maxAge := to, themeTTL
	if to == "system" {
		value, maxAge = "", -1
	}
	//nolint:gosec // G124: a UI preference the dashboard's scripts read; Secure follows the site scheme.
	http.SetCookie(c.Writer, &http.Cookie{
		Name: ThemeCookie, Value: value, Path: "/", MaxAge: maxAge,
		Secure: h.Auth != nil && h.Auth.Site().Secure, SameSite: http.SameSiteLaxMode,
	})
	c.Redirect(http.StatusSeeOther, refererPath(c))
}

// refererPath is the same-origin page a request came from, or "/".
func refererPath(c *gin.Context) string {
	u, err := url.Parse(c.GetHeader("Referer"))
	if err != nil || u.Host != c.Request.Host {
		return "/"
	}
	return auth.SafeReturnPath(u.RequestURI())
}

// withTheme marks a rendered page with the remembered theme (the pages
// follow the system's otherwise).
func withTheme(c *gin.Context, page []byte) []byte {
	theme, err := c.Cookie(ThemeCookie)
	if err != nil || (theme != "light" && theme != "dark") {
		return page
	}
	return bytes.Replace(page, []byte(`<html lang="en">`), []byte(`<html lang="en" data-theme="`+theme+`">`), 1)
}

package ui

import (
	"bytes"
	"net/http"
)

// ThemeCookie remembers the theme a viewer picked (light or dark), so the
// dashboard and the server-rendered pages agree; the dashboard writes it
// (frontend/dashboard/src/lib/preferences.ts) and the pages' theme link
// sets it. A UI preference, not a secret: readable by the dashboard's
// scripts, never trusted for anything.
const ThemeCookie = "nook_theme"

// WithTheme marks an HTML page with the theme r's cookie remembers, so it
// paints in that theme from the first frame (without one, pages follow the
// system). Anything but "light" or "dark" is ignored.
func WithTheme(r *http.Request, page []byte) []byte {
	cookie, err := r.Cookie(ThemeCookie)
	if err != nil || (cookie.Value != "light" && cookie.Value != "dark") {
		return page
	}
	return bytes.Replace(page, []byte(`<html lang="en">`), []byte(`<html lang="en" data-theme="`+cookie.Value+`">`), 1)
}

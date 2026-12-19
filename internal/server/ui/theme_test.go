package ui

import (
	"context"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"testing/fstest"
)

const themedIndex = `<!doctype html><html lang="en"><head></head><body><div id="root"></div></body></html>`

func TestDashboardPaintsInTheRememberedTheme(t *testing.T) {
	fsys := fstest.MapFS{"index.html": {Data: []byte(themedIndex)}}
	r := router(t, fsys, true)
	for cookie, want := range map[string]string{
		"light":  `<html lang="en" data-theme="light">`,
		"dark":   `<html lang="en" data-theme="dark">`,
		"":       `<html lang="en">`,
		`x"><a>`: `<html lang="en">`,
	} {
		req := httptest.NewRequestWithContext(context.Background(), http.MethodGet, "/w/acme", http.NoBody)
		if cookie != "" {
			req.AddCookie(&http.Cookie{Name: ThemeCookie, Value: cookie})
		}
		w := httptest.NewRecorder()
		r.ServeHTTP(w, req)
		if w.Code != http.StatusOK || !strings.Contains(w.Body.String(), want) {
			t.Fatalf("cookie %q: %d %q", cookie, w.Code, w.Body.String())
		}
		if w.Header().Get("Vary") != "Cookie" {
			t.Fatalf("cookie %q: Vary %q", cookie, w.Header().Get("Vary"))
		}
	}
}

// WithTheme finds the element by its exact markup, so the dashboard's page
// must keep it.
func TestDashboardIndexHasTheElementWithThemeMarks(t *testing.T) {
	src, err := os.ReadFile("../../../frontend/dashboard/index.html")
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(src), `<html lang="en">`) {
		t.Fatal(`frontend/dashboard/index.html lost <html lang="en">, so the remembered theme is no longer applied before the scripts run`)
	}
}

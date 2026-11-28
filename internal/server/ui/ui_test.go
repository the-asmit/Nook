package ui

import (
	"context"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"

	"github.com/gin-gonic/gin"
)

const index = `<!doctype html><html><head><script type="module" src="/static/index-a1b2.js"></script></head><body><div id="root"></div></body></html>`

func files() fstest.MapFS {
	return fstest.MapFS{
		"index.html":              {Data: []byte(index)},
		"static/index-a1b2.js":    {Data: []byte("console.log(1)")},
		"static/index-c3d4.css":   {Data: []byte("body{}")},
		"static/inter-e5f6.woff2": {Data: []byte("wOF2")},
		"static/nested/x.svg":     {Data: []byte("<svg/>")},
	}
}

func router(t *testing.T, fsys fstest.MapFS, signedIn bool) *gin.Engine {
	t.Helper()
	gin.SetMode(gin.TestMode)
	r := gin.New()
	var h *Handler
	var err error
	guard := func(c *gin.Context) bool {
		if !signedIn {
			c.Redirect(http.StatusSeeOther, "/signin?return_to="+c.Request.URL.RequestURI())
		}
		return signedIn
	}
	if fsys == nil {
		h, err = New(nil, guard)
	} else {
		h, err = New(fsys, guard)
	}
	if err != nil {
		t.Fatal(err)
	}
	h.Register(r)
	return r
}

func get(r http.Handler, method, target string) *httptest.ResponseRecorder {
	w := httptest.NewRecorder()
	r.ServeHTTP(w, httptest.NewRequestWithContext(context.Background(), method, target, http.NoBody))
	return w
}

func TestDashboardRoutesServeIndex(t *testing.T) {
	r := router(t, files(), true)
	for _, target := range []string{"/", "/w/acme", "/w/acme/apps/web/logs", "/account", "/account/tokens", "/admin", "/admin/nodes"} {
		w := get(r, http.MethodGet, target)
		if w.Code != http.StatusOK || w.Body.String() != index {
			t.Fatalf("GET %s: %d %q", target, w.Code, w.Body.String())
		}
		if w.Header().Get("Content-Security-Policy") != CSP || w.Header().Get("Cache-Control") != "no-cache" ||
			!strings.HasPrefix(w.Header().Get("Content-Type"), "text/html") {
			t.Fatalf("GET %s headers: %v", target, w.Header())
		}
	}
	if w := get(r, http.MethodHead, "/w/acme"); w.Code != http.StatusOK {
		t.Fatalf("HEAD: %d", w.Code)
	}
	if w := get(r, http.MethodGet, "/api/v1/apps"); w.Code != http.StatusNotFound {
		t.Fatalf("a non-dashboard path was served: %d", w.Code)
	}
}

func TestCSPAllowsNoInlineCode(t *testing.T) {
	for _, directive := range []string{"default-src 'none'", "script-src 'self'", "style-src 'self'", "frame-ancestors 'none'",
		"base-uri 'none'", "require-trusted-types-for 'script'"} {
		if !strings.Contains(CSP, directive) {
			t.Errorf("CSP lacks %q", directive)
		}
	}
	for _, unsafe := range []string{"unsafe-inline", "unsafe-eval", "data:", "*"} {
		if strings.Contains(CSP, unsafe) {
			t.Errorf("CSP allows %q", unsafe)
		}
	}
}

func TestSignedOutBrowsersAreSentToSignIn(t *testing.T) {
	w := get(router(t, files(), false), http.MethodGet, "/w/acme/apps/web?tab=logs")
	if w.Code != http.StatusSeeOther || w.Header().Get("Location") != "/signin?return_to=/w/acme/apps/web?tab=logs" {
		t.Fatalf("%d %v", w.Code, w.Header())
	}
}

func TestStaticFilesAreCachedForever(t *testing.T) {
	r := router(t, files(), false) // static files need no session
	for target, wantType := range map[string]string{
		"/static/index-a1b2.js":    "text/javascript; charset=utf-8",
		"/static/index-c3d4.css":   "text/css; charset=utf-8",
		"/static/inter-e5f6.woff2": "font/woff2",
		"/static/nested/x.svg":     "image/svg+xml",
	} {
		w := get(r, http.MethodGet, target)
		if w.Code != http.StatusOK || w.Header().Get("Content-Type") != wantType ||
			w.Header().Get("Cache-Control") != "public, max-age=31536000, immutable" {
			t.Fatalf("GET %s: %d %v", target, w.Code, w.Header())
		}
	}
	for _, target := range []string{"/static/", "/static/nested", "/static/missing.js", "/static/../index.html", "/static/%2e%2e/index.html"} {
		if w := get(r, http.MethodGet, target); w.Code != http.StatusNotFound && w.Code != http.StatusMovedPermanently {
			t.Fatalf("GET %s: %d %q", target, w.Code, w.Body.String())
		} else if strings.Contains(w.Body.String(), "root") {
			t.Fatalf("GET %s served index.html", target)
		}
	}
}

func TestWithoutTheDashboard(t *testing.T) {
	r := router(t, nil, true)
	w := get(r, http.MethodGet, "/")
	if w.Code != http.StatusServiceUnavailable || w.Body.String() != NotBuiltMessage {
		t.Fatalf("%d %q", w.Code, w.Body.String())
	}
	if w := get(r, http.MethodGet, "/static/index-a1b2.js"); w.Code != http.StatusNotFound {
		t.Fatalf("static without a dashboard: %d", w.Code)
	}
	if _, err := New(fstest.MapFS{}, func(*gin.Context) bool { return true }); err == nil {
		t.Fatal("a dashboard without index.html was accepted")
	}
}

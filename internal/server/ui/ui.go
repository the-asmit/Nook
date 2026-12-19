// Package ui serves the dashboard: the React app in frontend/, which
// `make frontend` builds into bundle/dist and nook-server embeds. Hashed
// files under /static/ are cached for a year; index.html, served for every
// dashboard route, is never cached and carries a strict
// Content-Security-Policy (scripts, styles and fonts from this origin
// only, no inline code).
//
// A binary built before the frontend (plain `go build` on a fresh clone)
// still works: the API and the server-rendered pages are unaffected, and
// dashboard routes answer with a message saying how to include it.
package ui

import (
	"bytes"
	"embed"
	"errors"
	"fmt"
	"io/fs"
	"mime"
	"net/http"
	"path"
	"regexp"
	"strings"
	"time"

	"github.com/gin-gonic/gin"
)

// The bundle directory always exists (its .gitignore is committed), so the
// pattern matches even before the frontend is built.
//
//go:embed all:bundle
var bundle embed.FS

// StaticPrefix is where the dashboard's hashed files are served
// (Vite's assetsDir).
const StaticPrefix = "/static/"

// CSP is the dashboard's Content-Security-Policy: everything from this
// origin only, no inline scripts or styles, no plugins, frames or base-URI
// changes, and Trusted Types so no code can assign HTML strings to the DOM.
// Avatars may come from the identity provider over HTTPS.
const CSP = "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' https:; " +
	"connect-src 'self'; manifest-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'; " +
	"require-trusted-types-for 'script'; trusted-types 'none'"

// NotBuiltMessage is the answer to dashboard routes in a binary built
// without the dashboard.
const NotBuiltMessage = "This nook-server binary was built without the dashboard. " +
	"Build it with `make build` (or `make frontend` before `go build`); the Docker image always includes it. " +
	"The API and the nook CLI work normally.\n"

// Embedded returns the built dashboard compiled into this binary, or false
// when it was built without it.
func Embedded() (fs.FS, bool) {
	dist, err := fs.Sub(bundle, "bundle/dist")
	if err != nil {
		return nil, false
	}
	if _, err := fs.Stat(dist, "index.html"); err != nil {
		return nil, false
	}
	return dist, true
}

// stylesheetLink finds the bundle's stylesheet in index.html.
var stylesheetLink = regexp.MustCompile(`<link rel="stylesheet"[^>]*href="(` + regexp.QuoteMeta(StaticPrefix) + `[A-Za-z0-9._-]+\.css)"`)

// Stylesheet returns the path of the dashboard's stylesheet in files, or
// "" without the dashboard. The server-rendered pages link it: its tokens,
// fonts and page classes (frontend/dashboard/src/pages.css) are theirs too.
func Stylesheet(files fs.FS) string {
	if files == nil {
		return ""
	}
	index, err := fs.ReadFile(files, "index.html")
	if err != nil {
		return ""
	}
	m := stylesheetLink.FindSubmatch(index)
	if m == nil {
		return ""
	}
	return string(m[1])
}

// Handler serves the dashboard.
type Handler struct {
	files fs.FS
	index []byte
	// signedIn reports whether the request carries a session; when it
	// does not, it has already answered (a redirect to sign-in).
	signedIn func(*gin.Context) bool
}

// New serves files (nil: built without the dashboard). signedIn guards the
// dashboard routes and answers for signed-out browsers itself.
func New(files fs.FS, signedIn func(*gin.Context) bool) (*Handler, error) {
	if signedIn == nil {
		return nil, errors.New("ui: signedIn is required")
	}
	h := &Handler{files: files, signedIn: signedIn}
	if files != nil {
		index, err := fs.ReadFile(files, "index.html")
		if err != nil {
			return nil, fmt.Errorf("read the dashboard's index.html: %w", err)
		}
		h.index = index
	}
	return h, nil
}

// Routes are the dashboard's client-side routes; anything else under
// them is resolved by the app itself (including its not-found page).
var Routes = []string{"/", "/w/*path", "/account", "/account/*path", "/admin", "/admin/*path"}

// Register mounts the dashboard routes and its static files.
func (h *Handler) Register(r gin.IRouter) {
	for _, route := range Routes {
		r.GET(route, h.page)
		r.HEAD(route, h.page)
	}
	r.GET(StaticPrefix+"*file", h.static)
	r.HEAD(StaticPrefix+"*file", h.static)
}

// NotFound answers paths no route matched: a browser loading a page gets
// the dashboard (status 404), which shows its own not-found page; API
// paths, other methods and non-browser clients get fallback (JSON).
func (h *Handler) NotFound(fallback gin.HandlerFunc) gin.HandlerFunc {
	return func(c *gin.Context) {
		r := c.Request
		p := r.URL.Path
		api := strings.HasPrefix(p, "/api/") || p == "/api" || strings.HasPrefix(p, "/internal/") || strings.HasPrefix(p, StaticPrefix)
		if api || (r.Method != http.MethodGet && r.Method != http.MethodHead) || !acceptsHTML(r) {
			fallback(c)
			return
		}
		h.serve(c, http.StatusNotFound)
	}
}

// acceptsHTML reports whether a request is a browser loading a page.
func acceptsHTML(r *http.Request) bool {
	if mode := r.Header.Get("Sec-Fetch-Mode"); mode != "" {
		return mode == "navigate"
	}
	return strings.Contains(r.Header.Get("Accept"), "text/html")
}

func (h *Handler) page(c *gin.Context) {
	h.serve(c, http.StatusOK)
}

func (h *Handler) serve(c *gin.Context, status int) {
	if h.files == nil {
		c.Header("Cache-Control", "no-store")
		c.Data(http.StatusServiceUnavailable, "text/plain; charset=utf-8", []byte(NotBuiltMessage))
		return
	}
	if !h.signedIn(c) {
		return
	}
	c.Header("Content-Security-Policy", CSP)
	// Always revalidated, so a new release's hashed files load at once.
	c.Header("Cache-Control", "no-cache")
	// The page carries the remembered theme, so it paints in it before the
	// scripts run.
	c.Header("Vary", "Cookie")
	c.Data(status, "text/html; charset=utf-8", WithTheme(c.Request, h.index))
}

// Static serves the dashboard's hashed files (the auth host mounts it for
// the stylesheet and fonts of its pages).
func (h *Handler) Static(c *gin.Context) { h.static(c) }

// static serves a hashed file. Names change with their content, so they
// can be cached forever; directories and anything else are not found.
func (h *Handler) static(c *gin.Context) {
	name := strings.TrimPrefix(path.Clean("/"+c.Param("file")), "/")
	if h.files == nil || name == "" || !fs.ValidPath(name) {
		notFound(c)
		return
	}
	full := path.Join(strings.Trim(StaticPrefix, "/"), name)
	info, err := fs.Stat(h.files, full)
	if err != nil || !info.Mode().IsRegular() {
		notFound(c)
		return
	}
	data, err := fs.ReadFile(h.files, full)
	if err != nil {
		notFound(c)
		return
	}
	c.Header("Content-Type", contentType(name))
	c.Header("Cache-Control", "public, max-age=31536000, immutable")
	http.ServeContent(c.Writer, c.Request, "", time.Time{}, bytes.NewReader(data))
}

// contentTypes fixes the types of what the build emits, independent of
// the system's MIME table (which may lack or misname some).
var contentTypes = map[string]string{
	".js":    "text/javascript; charset=utf-8",
	".css":   "text/css; charset=utf-8",
	".woff2": "font/woff2",
	".svg":   "image/svg+xml",
	".png":   "image/png",
}

func contentType(name string) string {
	ext := path.Ext(name)
	if ct, ok := contentTypes[ext]; ok {
		return ct
	}
	if ct := mime.TypeByExtension(ext); ct != "" {
		return ct
	}
	return "application/octet-stream"
}

func notFound(c *gin.Context) {
	c.Header("Cache-Control", "no-store")
	c.Data(http.StatusNotFound, "text/plain; charset=utf-8", []byte("not found\n"))
}

package gateway

import (
	"errors"
	"maps"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/the-asmit/nook/internal/platform/config"
	"github.com/the-asmit/nook/internal/routes"
)

func TestSitesAreHandedToTheirService(t *testing.T) {
	dashboard := newEchoUpstream(t)
	storage := newEchoUpstream(t)
	f := newFixture(t, func(c *Config) {
		c.Sites = []string{"nook.example.com=" + dashboard.URL, " storage.apps.localhost/nook=" + storage.URL}
		c.MaxBodyBytes = 1024
	})
	app := f.addApp("tool", routes.AccessPublic, routes.StateRunning, hostOf(newEchoUpstream(t)))

	r := f.do(http.MethodGet, "NOOK.example.com:443", "/w/acme?tab=a%20b", http.Header{
		"Cookie":               {"__Host-nook_session=abc"},
		"X-Forwarded-For":      {"203.0.113.9"},
		"X-Nook-Client-Ip":     {"203.0.113.9"},
		"X_nook_gateway_sEcRe": {"kept: another name"},
	}, http.NoBody)
	got := r.received(t)
	if got.Host != "NOOK.example.com:443" || got.Path != "/w/acme?tab=a%20b" {
		t.Errorf("the dashboard got host %q path %q", got.Host, got.Path)
	}
	// The dashboard's own cookies pass; addresses and Nook's headers come
	// from the gateway only.
	if c := got.Headers["Cookie"]; len(c) != 1 || c[0] != "__Host-nook_session=abc" {
		t.Errorf("cookies: %v", c)
	}
	if ff := got.Headers["X-Forwarded-For"]; len(ff) != 1 || ff[0] != "127.0.0.1" {
		t.Errorf("X-Forwarded-For: %v", ff)
	}
	if _, ok := got.Headers["X-Nook-Client-Ip"]; ok {
		t.Error("a client's X-Nook header reached the dashboard")
	}
	if n := f.metric(`nook_gateway_requests_total{app="site:nook.example.com",code="200"}`); n != 1 {
		t.Errorf("site requests metric = %v", n)
	}

	// Uploads are larger than an app's body limit.
	big := strings.Repeat("x", 4096)
	if up := f.do(http.MethodPut, "storage.apps.localhost", "/nook/key?X-Amz-Signature=s", nil, strings.NewReader(big)).received(t); up.Body != big || up.Host != "storage.apps.localhost" {
		t.Errorf("the storage got %d bytes for %q", len(up.Body), up.Host)
	}
	if r := f.do(http.MethodPost, app.Host, "/", nil, strings.NewReader(big)); r.status != http.StatusRequestEntityTooLarge && r.status != http.StatusBadGateway {
		t.Errorf("an app's body limit no longer holds: %d", r.status)
	}

	// Only what is below the site's path is reachable, however it is written.
	for _, path := range []string{"/", "/nookish/key", "/minio/admin/v3/info", "/nook/../minio/admin", "/nook/%2e%2e/minio/admin", "/nook/..%2fminio/admin"} {
		if r := f.do(http.MethodGet, "storage.apps.localhost", path, nil, http.NoBody); r.status != http.StatusNotFound {
			t.Errorf("%s reached the storage: %d %s", path, r.status, r.body)
		}
	}

	dashboard.Close()
	if r := f.do(http.MethodGet, "nook.example.com", "/", nil, http.NoBody); r.status != http.StatusBadGateway || strings.Contains(r.body, "127.0.0.1") {
		t.Errorf("an unreachable site: %d %s", r.status, r.body)
	}
	if r := f.do(http.MethodGet, "other.example.com", "/", nil, http.NoBody); r.status != http.StatusNotFound {
		t.Errorf("a host that is no site: %d", r.status)
	}
}

func TestSitesGetCertificatesAndHTTPSRedirects(t *testing.T) {
	f := newFixture(t, func(c *Config) {
		c.AppsBaseURL = "https://apps.example.com"
		c.Sites = []string{"nook.example.com=http://127.0.0.1:3002"}
	})
	policy := hostPolicy(f.h.fixedHost, f.table, f.h.cp.knownHost)
	if err := policy(t.Context(), "Nook.example.com"); err != nil {
		t.Errorf("no certificate for a site: %v", err)
	}
	if err := policy(t.Context(), "www.nook.example.com"); !errors.Is(err, errUnknownHost) {
		t.Errorf("a certificate for a host next to a site: %v", err)
	}
	rec := httptest.NewRecorder()
	f.h.redirectToHTTPS(rec, httptest.NewRequestWithContext(t.Context(), http.MethodGet, "http://nook.example.com/w/acme", http.NoBody))
	if rec.Code != http.StatusPermanentRedirect || rec.Header().Get("Location") != "https://nook.example.com/w/acme" {
		t.Errorf("redirect: %d %q", rec.Code, rec.Header().Get("Location"))
	}
}

func TestSitesConfiguration(t *testing.T) {
	prod := map[string]string{
		"NOOK_ENV": "production", "NOOK_REDIS_URL": "rediss://redis.internal:6379/0", "NOOK_GATEWAY_SECRET": testSecret,
		"NOOK_APPS_BASE_URL": "https://apps.example.com", "NOOK_GATEWAY_ACME_EMAIL": "ops@example.com",
		"NOOK_GATEWAY_CONTROL_PLANE_URL": "https://127.0.0.1:3002",
	}
	load := func(sites string, more map[string]string) error {
		environ := maps.Clone(prod)
		environ["NOOK_GATEWAY_SITES"] = sites
		maps.Copy(environ, more)
		_, err := config.Load[Config](environ)
		return err
	}
	if err := load("nook.example.com=https://127.0.0.1:3002, storage.apps.example.com/a=https://127.0.0.1:9000,storage.apps.example.com/b=https://127.0.0.1:9000", nil); err != nil {
		t.Errorf("two sites: %v", err)
	}
	if err := load("nook.example.com=http://127.0.0.1:3002", map[string]string{"NOOK_ALLOW_PLAINTEXT_INTERNAL": "true"}); err != nil {
		t.Errorf("a plaintext service on this machine: %v", err)
	}
	for name, sites := range map[string]string{
		"no URL":                 "nook.example.com",
		"not a URL":              "nook.example.com=127.0.0.1:3002",
		"a path":                 "nook.example.com=https://127.0.0.1:3002/x",
		"a path with dots":       "nook.example.com/a/../b=https://127.0.0.1:3002",
		"an empty path":          "nook.example.com/=https://127.0.0.1:3002",
		"credentials":            "nook.example.com=https://u:p@127.0.0.1:3002",
		"a single label":         "nook=https://127.0.0.1:3002",
		"an upper-case host":     "Nook.example.com=https://127.0.0.1:3002",
		"a wildcard":             "*.example.com=https://127.0.0.1:3002",
		"the auth host":          "auth.apps.example.com=https://127.0.0.1:3002",
		"an app's host":          "tool--ws.apps.example.com=https://127.0.0.1:3002",
		"the apps domain":        "apps.example.com=https://127.0.0.1:3002",
		"a repeated host":        "nook.example.com=https://127.0.0.1:1,nook.example.com=https://127.0.0.1:2",
		"plaintext not allowed":  "nook.example.com=http://127.0.0.1:3002",
		"plaintext to elsewhere": "nook.example.com=http://nook.internal.example:3002",
	} {
		if err := load(sites, nil); err == nil || !strings.Contains(err.Error(), "NOOK_GATEWAY_SITES") {
			t.Errorf("%s: %v", name, err)
		}
	}
}

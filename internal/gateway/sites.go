package gateway

import (
	"errors"
	"fmt"
	"net/http"
	"net/http/httputil"
	"net/url"
	"regexp"
	"slices"
	"strings"

	"github.com/the-asmit/nook/internal/platform/config"
	"github.com/the-asmit/nook/internal/routes"
)

// siteHostPattern is a lower-case DNS name with at least two labels.
var siteHostPattern = regexp.MustCompile(`^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$`)

// sitePathPattern is a path a site may be limited to: whole segments, no
// dots at their start.
var sitePathPattern = regexp.MustCompile(`^(/[A-Za-z0-9_-][A-Za-z0-9._-]{0,62}){1,4}$`)

// site is one entry of NOOK_GATEWAY_SITES.
type site struct {
	host string
	// path limits the site to what is below it ("": everything).
	path   string
	target *url.URL
	proxy  *httputil.ReverseProxy
}

// serves reports whether a request path belongs to the site. A path with
// dot segments never does: the service could resolve it to somewhere else.
func (s *site) serves(p string) bool {
	if s.path == "" {
		return true
	}
	if slices.ContainsFunc(strings.Split(p, "/"), func(seg string) bool { return seg == "." || seg == ".." }) {
		return false
	}
	return p == s.path || strings.HasPrefix(p, s.path+"/")
}

// parseSites reads NOOK_GATEWAY_SITES: fixed hosts, outside the route
// table, and the service each one is handed to. They let one server put
// the dashboard and the object storage on the same port 443 as its apps.
func (c *Config) parseSites() ([]*site, error) {
	base := c.base()
	var sites []*site
	var errs []error
	refuse := func(entry, why string) {
		errs = append(errs, fmt.Errorf("NOOK_GATEWAY_SITES: %q %s", entry, why))
	}
	for _, entry := range c.Sites {
		entry = strings.TrimSpace(entry)
		if entry == "" {
			continue
		}
		name, raw, ok := strings.Cut(entry, "=")
		host, path, limited := strings.Cut(name, "/")
		if limited {
			path = "/" + path
		}
		u, err := url.Parse(raw)
		if !ok || err != nil || (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" || u.User != nil ||
			strings.Trim(u.Path, "/") != "" || u.RawQuery != "" || u.Fragment != "" {
			refuse(entry, "is not host[/path]=http(s)://address[:port]")
			continue
		}
		_, _, isApp := base.Parse(host)
		switch {
		case len(host) > 253 || !siteHostPattern.MatchString(host):
			refuse(entry, "does not start with a lower-case host name")
		case limited && !sitePathPattern.MatchString(path):
			refuse(entry, "has an invalid path")
		case host == base.AuthHost() || host == base.Domain || isApp:
			refuse(entry, "names a host of the apps domain that Nook uses itself")
		case slices.ContainsFunc(sites, func(s *site) bool { return s.host == host && s.path == path }):
			refuse(entry, "repeats a host and path")
		case u.Scheme == "http" && !c.Environment.IsDevelopment() && (!c.AllowPlaintextInternal || !config.IsInternalHost(u.Hostname())):
			refuse(entry, "needs https:// outside development (or an internal host with NOOK_ALLOW_PLAINTEXT_INTERNAL=true)")
		default:
			sites = append(sites, &site{host: host, path: path, target: u})
		}
	}
	return sites, errors.Join(errs...)
}

// newSites groups the sites by host and builds their proxies. The Host
// header stays the one the client used: the dashboard checks it and
// storage signatures cover it.
func (h *handler) newSites(sites []*site, transport http.RoundTripper) map[string][]*site {
	out := make(map[string][]*site, len(sites))
	for _, s := range sites {
		s.proxy = &httputil.ReverseProxy{
			Rewrite: func(pr *httputil.ProxyRequest) {
				pr.SetURL(s.target)
				pr.Out.Host = pr.In.Host
				h.forwardHeaders(pr)
			},
			Transport:     transport,
			FlushInterval: -1, // logs and events stream as they come
			ErrorHandler: func(w http.ResponseWriter, r *http.Request, err error) {
				if r.Context().Err() != nil {
					return // the client went away
				}
				h.logger.WarnContext(r.Context(), "site unreachable", "site", s.host, "error", err.Error())
				page(w, r, http.StatusBadGateway, "Not reachable", "This service did not answer. Try again in a moment.", nil)
			},
		}
		out[s.host] = append(out[s.host], s)
	}
	return out
}

// knownSite reports whether host is one of the fixed sites.
func (h *handler) knownSite(host string) bool { return len(h.sites[host]) > 0 }

// serveSite hands a request for a site's host to its service.
func (h *handler) serveSite(w http.ResponseWriter, r *http.Request, host string) {
	for _, s := range h.sites[host] {
		if s.serves(r.URL.Path) {
			s.proxy.ServeHTTP(w, r)
			return
		}
	}
	page(w, r, http.StatusNotFound, "Not found", "There is nothing at this address.", nil)
}

// siteLabel is a site's metric and log label: bounded by the
// configuration, and never the shape of an app's (workspace/app).
func siteLabel(host string) string { return "site:" + host }

// requestHost is the host a request names, normalized.
func requestHost(r *http.Request) string {
	return strings.ToLower(strings.TrimSuffix(routes.StripPort(r.Host), "."))
}

// siteHosts lists the sites' hosts, sorted (startup log).
func (h *handler) siteHosts() []string {
	out := make([]string, 0, len(h.sites))
	for host := range h.sites {
		out = append(out, host)
	}
	slices.Sort(out)
	return out
}

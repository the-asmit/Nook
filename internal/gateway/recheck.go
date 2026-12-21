package gateway

import (
	"context"
	"net/http"
	"time"

	"github.com/the-asmit/nook/internal/routes"
)

// defaultRecheck is how often an open request's access is checked again
// when decisions are not cached (NOOK_GATEWAY_ACCESS_CACHE_TTL=0).
const defaultRecheck = 30 * time.Second

// watchAccess ends a request to an app when the visitor's access ends
// while it is still open. Access is decided when a request arrives, but
// WebSockets and streamed responses can stay open for hours; without this
// a revoked grant, a removed member, a signed-out session, a stricter
// access mode or a deleted app would keep a connection that was opened
// before the change. Canceling the request's context makes the reverse
// proxy close both sides of an upgraded connection and abort a stream.
//
// The check runs every access-cache period, so revoking access takes
// effect within the same window for open connections as for new requests.
// It stops when the request ends.
func (h *handler) watchAccess(ctx context.Context, end context.CancelFunc, r *http.Request, host string) {
	every := h.recheckEvery
	go func() {
		t := time.NewTicker(every)
		defer t.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-t.C:
			}
			if !h.stillAllowed(ctx, r, host) {
				h.logger.InfoContext(ctx, "access ended for an open request", "host", host)
				end()
				return
			}
		}
	}()
}

// stillAllowed reports whether the request may stay open: the app still
// exists and is public, or the visitor's session still grants access. A
// control plane that cannot be reached keeps the request open (the next
// period asks again) so that a brief outage does not drop every
// connection; new requests are refused meanwhile.
func (h *handler) stillAllowed(ctx context.Context, r *http.Request, host string) bool {
	route, ok := h.table.lookup(host)
	if !ok {
		return false
	}
	if route.Access == routes.AccessPublic {
		return true
	}
	token, ok := h.site(host).Cookie(r, sessionCookie)
	if !ok {
		return false
	}
	res, _, err := h.cache.get(ctx, token, host, h.cp.check)
	if err != nil {
		return ctx.Err() == nil
	}
	return res.Status == "ok"
}

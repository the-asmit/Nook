package web

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gin-gonic/gin"

	"github.com/the-asmit/nook/internal/platform/config"
)

// The auth host keys its limits on the visitor's address the gateway
// reports, and only on requests that carry the gateway secret.
func TestAuthHostUsesTheGatewaysClientIP(t *testing.T) {
	v := &visitorPages{VisitorDeps: VisitorDeps{GatewaySecret: config.NewSecret("s3cret-for-the-gateway")}}
	for _, tc := range []struct {
		name, secret, ip, want string
		status                 int
	}{
		{"forwarded", "s3cret-for-the-gateway", "203.0.113.7", "203.0.113.7", http.StatusOK},
		{"mapped", "s3cret-for-the-gateway", "::ffff:203.0.113.7", "203.0.113.7", http.StatusOK},
		{"invalid header", "s3cret-for-the-gateway", "not an address", "192.0.2.1", http.StatusOK},
		{"no secret", "", "203.0.113.7", "", http.StatusNotFound},
	} {
		t.Run(tc.name, func(t *testing.T) {
			var got string
			r := gin.New()
			r.GET("/", v.requireGateway, func(c *gin.Context) {
				if a := clientIP(c); a != nil {
					got = a.String()
				}
				c.Status(http.StatusOK)
			})
			req := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/", http.NoBody)
			req.RemoteAddr = "192.0.2.1:4000"
			req.Header.Set(GatewayHeader, tc.secret)
			req.Header.Set(ClientIPHeader, tc.ip)
			w := httptest.NewRecorder()
			r.ServeHTTP(w, req)
			if w.Code != tc.status || got != tc.want {
				t.Fatalf("status %d, address %q; want %d, %q", w.Code, got, tc.status, tc.want)
			}
		})
	}
}

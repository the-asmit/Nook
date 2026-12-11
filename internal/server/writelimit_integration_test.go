//go:build integration

package server

import (
	"fmt"
	"net/http"
	"strconv"
	"testing"
)

// TestAPIWritesAreLimitedPerUser proves the general limit on signed-in
// users' state-changing requests: past it they get 429 with Retry-After,
// reads still work, and other users have their own allowance.
func TestAPIWritesAreLimitedPerUser(t *testing.T) {
	e := startEnvWith(t, map[string]string{"NOOK_API_WRITES_PER_MINUTE": "10"})
	alice, carol := e.newUser("alice@nook.test"), e.newUser("carol@nook.test")

	for i := range 10 {
		expectStatus(t, e.as(alice, http.MethodPost, "/api/v1/tokens", map[string]string{"name": fmt.Sprintf("t%d", i)}), 201, "token")
	}
	r := e.as(alice, http.MethodPost, "/api/v1/tokens", map[string]string{"name": "one too many"})
	if r.status != http.StatusTooManyRequests || r.errorCode(t) != "rate_limited" {
		t.Fatalf("write over the limit: %d %s, want 429 rate_limited", r.status, r.body)
	}
	if s, err := strconv.Atoi(r.header.Get("Retry-After")); err != nil || s < 1 || s > 60 {
		t.Fatalf("Retry-After = %q", r.header.Get("Retry-After"))
	}
	// Failed requests count too: a script that keeps going stays limited.
	expectStatus(t, e.as(alice, http.MethodDelete, "/api/v1/tokens/0193a4f0-0000-7000-8000-000000000000", nil), http.StatusTooManyRequests, "delete over the limit")
	expectStatus(t, e.as(alice, http.MethodGet, "/api/v1/tokens", nil), http.StatusOK, "reads are not limited")
	expectStatus(t, e.as(carol, http.MethodPost, "/api/v1/tokens", map[string]string{"name": "carol's"}), 201, "another user")
}

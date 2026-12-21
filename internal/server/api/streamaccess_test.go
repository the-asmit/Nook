package api

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"sync/atomic"
	"testing"
	"time"

	"github.com/the-asmit/nook/internal/auth"
	"github.com/the-asmit/nook/internal/workspace"
)

func TestEndWhenRefusedEndsTheStreamOnceRefused(t *testing.T) {
	var asked atomic.Int32
	ctx, cancel := endWhenRefused(t.Context(), 5*time.Millisecond, func(context.Context) bool {
		return asked.Add(1) < 3
	})
	defer cancel()
	select {
	case <-ctx.Done():
	case <-time.After(5 * time.Second):
		t.Fatal("the stream was not ended after the check refused")
	}
	if !streamEnded(ctx) {
		t.Fatalf("cause = %v, want errAccessEnded", context.Cause(ctx))
	}
	if n := asked.Load(); n != 3 {
		t.Fatalf("asked %d times, want 3 (two allowed, then refused)", n)
	}
}

func TestEndWhenRefusedStopsWithTheStream(t *testing.T) {
	var asked atomic.Int32
	ctx, cancel := endWhenRefused(t.Context(), time.Hour, func(context.Context) bool {
		asked.Add(1)
		return true
	})
	cancel()
	<-ctx.Done()
	if streamEnded(ctx) {
		t.Fatal("a stream that ended by itself is reported as access ended")
	}
	if asked.Load() != 0 {
		t.Fatal("checked before the first period")
	}
}

// A caller whose credential no longer authenticates loses the stream
// without the resource being looked at.
func TestStillAllowedRefusesInvalidCredentials(t *testing.T) {
	// Stores are nil: every credential below is rejected before any lookup.
	a := auth.NewAuthenticator(&auth.Sessions{}, &auth.APITokens{}, auth.Site{Origin: "https://nook.test", Secure: true},
		slog.New(slog.NewTextHandler(io.Discard, nil)))
	h := &V1{V1Deps: V1Deps{Auth: a}}
	for name, header := range map[string]string{"no credentials": "", "invalid token": "Bearer not-a-token"} {
		r := httptest.NewRequestWithContext(t.Context(), http.MethodGet, "/", http.NoBody)
		if header != "" {
			r.Header.Set("Authorization", header)
		}
		asked := false
		ok := h.stillAllowed(t.Context(), r, workspace.Actor{}, func(context.Context, workspace.Actor) error {
			asked = true
			return errors.New("unexpected")
		})
		if ok || asked {
			t.Errorf("%s: allowed = %v, resource checked = %v", name, ok, asked)
		}
	}
}

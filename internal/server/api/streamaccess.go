package api

import (
	"context"
	"errors"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/the-asmit/nook/internal/apperr"
	"github.com/the-asmit/nook/internal/auth"
	"github.com/the-asmit/nook/internal/workspace"
)

// streamRecheck is how often an open stream checks again that its caller
// may still see it.
const streamRecheck = 30 * time.Second

// errAccessEnded ends a stream whose caller lost access while it was open.
var errAccessEnded = errors.New("access to this stream ended")

// whileAllowed returns a context for a long-lived stream (followed logs)
// that ends when its caller may no longer see it: the session or token
// was revoked or expired, the account was disabled, or allowed (run with
// the freshly authenticated caller) refuses, for example because the
// caller left the workspace. Access is checked when a stream opens, but a
// stream can stay open for an hour; without this it would keep sending
// to someone who signed out or was removed. Errors that do not classify
// (the database briefly unreachable) keep the stream; the next period
// asks again. Call the returned cancel function when the stream ends.
func (h *V1) whileAllowed(c *gin.Context, allowed func(ctx context.Context, a workspace.Actor) error) (context.Context, context.CancelFunc) {
	// gin reuses c once the handler returns, so the checks must not hold it.
	r, caller := c.Request, actor(c)
	return endWhenRefused(r.Context(), streamRecheck, func(ctx context.Context) bool {
		return h.stillAllowed(ctx, r, caller, allowed)
	})
}

// endWhenRefused returns a context that ends with errAccessEnded as soon
// as ok, asked every period, returns false. The returned cancel function
// stops the checks.
func endWhenRefused(parent context.Context, every time.Duration, ok func(context.Context) bool) (context.Context, context.CancelFunc) {
	ctx, cancel := context.WithCancelCause(parent)
	go func() {
		t := time.NewTicker(every)
		defer t.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-t.C:
			}
			if !ok(ctx) {
				cancel(errAccessEnded)
				return
			}
		}
	}()
	return ctx, func() { cancel(context.Canceled) }
}

func (h *V1) stillAllowed(ctx context.Context, r *http.Request, caller workspace.Actor, allowed func(ctx context.Context, a workspace.Actor) error) bool {
	p, err := h.Auth.Authenticate(r.WithContext(ctx))
	switch {
	case errors.Is(err, auth.ErrInvalidCredentials):
		return false
	case err != nil:
		return ctx.Err() == nil
	case p == nil || p.User.ID != caller.UserID:
		return false
	}
	if err := allowed(ctx, caller); err != nil {
		if _, classified := apperr.As(err); classified {
			return false
		}
		return ctx.Err() == nil
	}
	return true
}

// streamEnded reports whether ctx (from whileAllowed) ended because the
// caller lost access.
func streamEnded(ctx context.Context) bool {
	return errors.Is(context.Cause(ctx), errAccessEnded)
}

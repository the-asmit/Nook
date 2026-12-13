package identity

// Limits of password and code attempts and of emails, shared by every
// password-account flow.

import (
	"context"
	"fmt"
	"net/netip"
	"time"
	"uuid"

	"github.com/the-asmit/nook/internal/audit"
	"github.com/the-asmit/nook/internal/ratelimit"
	"github.com/the-asmit/nook/internal/store"
)

// Growing delays for wrong passwords and codes (never a lockout): per
// account (also for addresses without one, so the answer cannot tell) and
// per client address.
var (
	backoffAccount = &ratelimit.Backoff{Name: "signin_account", Free: 5, Base: time.Second, Max: 15 * time.Minute, Forget: time.Hour}
	backoffIP      = &ratelimit.Backoff{Name: "signin_ip", Free: 20, Base: time.Second, Max: 15 * time.Minute, Forget: time.Hour}
	backoffCode    = &ratelimit.Backoff{Name: "signin_code", Free: 5, Base: 2 * time.Second, Max: 15 * time.Minute, Forget: time.Hour}
)

// Emails a client or an address can make Nook send per hour; past the
// per-address limit requests are silently not sent (the answer must not
// differ), past the per-client one they are refused.
var (
	mailPerIP      = ratelimit.Rule{Name: "auth_mail_ip", Limit: 20, Window: time.Hour}
	mailPerAddress = ratelimit.Rule{Name: "auth_mail_address", Limit: 3, Window: time.Hour}
)

// SlowDownError means too many failed attempts: try again after Wait.
type SlowDownError struct{ Wait time.Duration }

func (e *SlowDownError) Error() string {
	return fmt.Sprintf("too many attempts; try again in %s", e.Wait.Round(time.Second))
}

// attempt starts an attempt under b for key, counted before it is checked
// (Succeed clears it when it turns out right), or refuses while key waits.
func (a *Accounts) attempt(ctx context.Context, b *ratelimit.Backoff, key string) error {
	w, err := a.Limiter.Attempt(ctx, b, key)
	if err != nil {
		return err
	}
	if w > 0 {
		return &SlowDownError{Wait: w}
	}
	return nil
}

// checkWait refuses while key waits under b.
func (a *Accounts) checkWait(ctx context.Context, b *ratelimit.Backoff, key string) error {
	w, err := a.Limiter.Wait(ctx, b, key)
	if err != nil {
		return err
	}
	if w > 0 {
		return &SlowDownError{Wait: w}
	}
	return nil
}

// fail records a failure for key under b. An error means the failure could
// not be counted, and the caller refuses the attempt rather than leave
// guessing unlimited.
func (a *Accounts) fail(ctx context.Context, b *ratelimit.Backoff, key string) error {
	if _, err := a.Limiter.Fail(ctx, b, key); err != nil {
		return fmt.Errorf("count a failed attempt: %w", err)
	}
	return nil
}

// succeed clears key's failures under b after a success; if that fails the
// delay only lasts until it expires, so it is logged, not returned.
func (a *Accounts) succeed(ctx context.Context, b *ratelimit.Backoff, key string) {
	if err := a.Limiter.Succeed(ctx, b, key); err != nil {
		a.logger.WarnContext(ctx, "clear failed attempts", "backoff", b.Name, "error", err.Error())
	}
}

// auditFailure records a failed sign-in step for an account. It is logged,
// not returned, when it fails: the answer must not differ for addresses
// that have an account.
func (a *Accounts) auditFailure(ctx context.Context, userID uuid.UUID, ip *netip.Addr, meta map[string]any) {
	// After the answer, so a wrong password takes as long for an address
	// with an account as for one without.
	a.later(ctx, "failed sign-in audit", func(ctx context.Context) error {
		return a.store.InTx(ctx, func(q *store.Queries) error {
			return audit.Record(ctx, q, &audit.Entry{IP: ip, Action: audit.ActionSignInFailed,
				TargetType: audit.TargetUser, TargetID: userID.String(), Metadata: meta})
		})
	})
}

// allowMail reports whether an email to address may go out now; a client
// over its limit gets an error.
func (a *Accounts) allowMail(ctx context.Context, address string, ip *netip.Addr) (bool, error) {
	if ip != nil {
		res, err := a.Limiter.Allow(ctx, mailPerIP, ip.String())
		if err != nil {
			return false, err
		}
		if !res.Allowed {
			return false, &SlowDownError{Wait: res.RetryAfter}
		}
	}
	key := ratelimit.EmailKey(address)
	res, err := a.Limiter.Allow(ctx, mailPerAddress, key)
	if err != nil {
		return false, err
	}
	if !res.Allowed {
		// The answer stays the same, so this line is the only trace when
		// someone asks why an email never came. The key is a hash of the
		// address, never the address.
		a.logger.InfoContext(ctx, "email not sent: too many to this address this hour", "address_key", key)
	}
	return res.Allowed, nil
}

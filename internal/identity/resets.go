package identity

import (
	"context"
	"fmt"
	"net/netip"
	"uuid"

	"github.com/the-asmit/nook/internal/apperr"
	"github.com/the-asmit/nook/internal/audit"
	"github.com/the-asmit/nook/internal/auth"
	nookmail "github.com/the-asmit/nook/internal/mail"
	"github.com/the-asmit/nook/internal/password"
	"github.com/the-asmit/nook/internal/ratelimit"
	"github.com/the-asmit/nook/internal/store"
)

// RequestReset sends a reset link for email if it has an account with a
// password, and otherwise an email saying there is none; the answer is the
// same either way.
func (a *Accounts) RequestReset(ctx context.Context, rawEmail string, ip *netip.Addr) error {
	email, err := normalizeEmail(rawEmail)
	if err != nil {
		return err
	}
	allowed, err := a.allowMail(ctx, email, ip)
	if err != nil || !allowed {
		return err
	}
	// The rest depends on the address, so it runs after the answer.
	a.later(ctx, "password reset", func(ctx context.Context) error { return a.requestReset(ctx, email, ip) })
	return nil
}

// requestReset stores a reset link for an account with a password and
// queues the email (or the "no account" one).
func (a *Accounts) requestReset(ctx context.Context, email string, ip *netip.Addr) error {
	raw := auth.NewSecret()
	kind := nookmail.KindResetUnknown
	txErr := a.store.InTx(ctx, func(q *store.Queries) error {
		user, err := q.GetUserByEmail(ctx, email)
		if store.IsNotFound(err) {
			return nil
		}
		if err != nil {
			return fmt.Errorf("look up the account: %w", err)
		}
		if _, err := q.GetPassword(ctx, user.ID); store.IsNotFound(err) || user.DisabledAt != nil {
			return nil
		} else if err != nil {
			return fmt.Errorf("read the password: %w", err)
		}
		kind = nookmail.KindReset
		if err := q.InvalidateEmailTokens(ctx, store.InvalidateEmailTokensParams{Email: email, Purpose: purposeReset}); err != nil {
			return fmt.Errorf("retire earlier links: %w", err)
		}
		if err := q.CreateEmailToken(ctx, store.CreateEmailTokenParams{TokenHash: auth.Hash(raw), Purpose: purposeReset,
			Email: email, UserID: &user.ID, TtlSeconds: ResetLinkTTL.Seconds()}); err != nil {
			return fmt.Errorf("store the link: %w", err)
		}
		return audit.Record(ctx, q, &audit.Entry{IP: ip, Action: audit.ActionPasswordResetRequest,
			TargetType: audit.TargetUser, TargetID: user.ID.String()})
	})
	if txErr != nil {
		return txErr
	}
	if kind == nookmail.KindReset {
		return a.send(ctx, kind, email, "/reset?token="+raw, "Choose a new password", "30 minutes")
	}
	return a.send(ctx, kind, email, "/signin", "Go to sign-in", "")
}

// PeekReset reports whether a reset link still works, without using it.
func (a *Accounts) PeekReset(ctx context.Context, raw string) (string, error) {
	if !auth.LooksLikeSecret(raw) {
		return "", ErrLinkInvalid
	}
	t, err := a.store.PeekEmailToken(ctx, store.PeekEmailTokenParams{TokenHash: auth.Hash(raw), Purpose: purposeReset})
	if store.IsNotFound(err) {
		return "", ErrLinkInvalid
	}
	if err != nil {
		return "", fmt.Errorf("read the link: %w", err)
	}
	return t.Email, nil
}

// Reset sets a new password with a reset link: every session ends, other
// reset links stop working, and the account gets a notice.
func (a *Accounts) Reset(ctx context.Context, raw, pw string, ip *netip.Addr) error {
	if !auth.LooksLikeSecret(raw) {
		return ErrLinkInvalid
	}
	email, err := a.PeekReset(ctx, raw)
	if err != nil {
		return err
	}
	if weakErr := password.Check(pw, email); weakErr != nil {
		return apperr.Invalid("weak_password", "%s", weakErr.Error())
	}
	hash, err := password.Hash(pw)
	if err != nil {
		return err
	}
	txErr := a.store.InTx(ctx, func(q *store.Queries) error {
		t, err := q.UseEmailToken(ctx, store.UseEmailTokenParams{TokenHash: auth.Hash(raw), Purpose: purposeReset})
		if store.IsNotFound(err) {
			return ErrLinkInvalid
		}
		if err != nil {
			return fmt.Errorf("use the link: %w", err)
		}
		return a.replacePassword(ctx, q, *t.UserID, hash, uuid.UUID{}, audit.ActionPasswordReset, ip)
	})
	if txErr != nil {
		return txErr
	}
	a.succeed(ctx, backoffAccount, ratelimit.EmailKey(email))
	a.notifyChanged(ctx, email)
	return nil
}

// notifyChanged queues the "password changed" notice. The change has
// committed by then, so a failure to queue is logged, not returned: the
// person must not be told the change failed when it did not.
func (a *Accounts) notifyChanged(ctx context.Context, email string) {
	if err := a.send(ctx, nookmail.KindPasswordChanged, email, "/forgot", "Reset your password", ""); err != nil {
		a.logger.ErrorContext(ctx, "queue the password-changed notice", "kind", nookmail.KindPasswordChanged, "error", err.Error())
	}
}

package identity

import (
	"context"
	"fmt"
	"net/netip"
	"uuid"

	"github.com/the-asmit/nook/internal/apperr"
	"github.com/the-asmit/nook/internal/audit"
	"github.com/the-asmit/nook/internal/auth"
	"github.com/the-asmit/nook/internal/password"
	"github.com/the-asmit/nook/internal/store"
)

// ChangePassword sets a new password for a signed-in user who knows the
// current one; their other sessions end and they get a notice.
func (a *Accounts) ChangePassword(ctx context.Context, p *auth.Principal, current, next string, ip *netip.Addr) error {
	key := userKey(p.User.ID)
	if err := a.attempt(ctx, backoffAccount, key); err != nil {
		return err
	}
	// Without a password there is nothing to change (and no failure to count).
	if _, err := a.store.GetPassword(ctx, p.User.ID); store.IsNotFound(err) {
		return ErrNoPassword
	} else if err != nil {
		return fmt.Errorf("read the password: %w", err)
	}
	if _, ok, err := a.checkPassword(ctx, p.User.Email, current); err != nil {
		return err
	} else if !ok {
		return apperr.Invalid("wrong_password", "the current password is not right")
	}
	a.succeed(ctx, backoffAccount, key)
	if err := password.Check(next, p.User.Email); err != nil {
		return apperr.Invalid("weak_password", "%s", err.Error())
	}
	hash, err := password.Hash(next)
	if err != nil {
		return err
	}
	err = a.store.InTx(ctx, func(q *store.Queries) error {
		return a.replacePassword(ctx, q, p.User.ID, hash, p.CredentialID, audit.ActionPasswordChange, ip)
	})
	if err != nil {
		return err
	}
	a.notifyChanged(ctx, p.User.Email)
	return nil
}

// endOtherSessions ends every session of the user but keep (zero: all of
// them) and every visitor session, after a change to how the account
// signs in.
func endOtherSessions(ctx context.Context, q *store.Queries, userID, keep uuid.UUID) error {
	if _, err := q.RevokeOtherUserSessions(ctx, store.RevokeOtherUserSessionsParams{UserID: userID, Keep: keep}); err != nil {
		return fmt.Errorf("end sessions: %w", err)
	}
	// A CLI login approved from one of those sessions but not collected
	// yet would still turn into an API token.
	if err := q.ExpireUserDeviceApprovals(ctx, &userID); err != nil {
		return fmt.Errorf("expire device approvals: %w", err)
	}
	return revokeVisitorSessions(ctx, q, userID)
}

// replacePassword stores hash and ends every session but keep (zero:
// all of them).
func (a *Accounts) replacePassword(ctx context.Context, q *store.Queries, userID uuid.UUID, hash string, keep uuid.UUID, action string, ip *netip.Addr) error {
	if err := q.SetPassword(ctx, store.SetPasswordParams{UserID: userID, Hash: hash}); err != nil {
		return fmt.Errorf("store the password: %w", err)
	}
	if err := endOtherSessions(ctx, q, userID, keep); err != nil {
		return err
	}
	user, err := q.GetUser(ctx, userID)
	if err != nil {
		return fmt.Errorf("read the user: %w", err)
	}
	if err := q.InvalidateEmailTokens(ctx, store.InvalidateEmailTokensParams{Email: user.Email, Purpose: purposeReset}); err != nil {
		return fmt.Errorf("retire reset links: %w", err)
	}
	return audit.Record(ctx, q, &audit.Entry{ActorID: &userID, IP: ip, Action: action, TargetType: audit.TargetUser, TargetID: userID.String()})
}

// ErrPasswordExists means the account has a password already (change it
// instead).
var ErrPasswordExists = apperr.Conflict("password_exists", "this account has a password; change it instead")

// AddPassword gives an account that signs in only through providers a
// password for its (provider-verified) address. Like linking a method, it
// needs a recent sign-in (checked by the caller).
func (a *Accounts) AddPassword(ctx context.Context, p *auth.Principal, pw string, ip *netip.Addr) error {
	if err := password.Check(pw, p.User.Email); err != nil {
		return apperr.Invalid("weak_password", "%s", err.Error())
	}
	hash, err := password.Hash(pw)
	if err != nil {
		return err
	}
	return a.store.InTx(ctx, func(q *store.Queries) error {
		if _, err := q.LockUser(ctx, p.User.ID); err != nil {
			return fmt.Errorf("lock the user: %w", err)
		}
		if _, err := q.GetPassword(ctx, p.User.ID); err == nil {
			return ErrPasswordExists
		} else if !store.IsNotFound(err) {
			return fmt.Errorf("read the password: %w", err)
		}
		if err := q.SetPassword(ctx, store.SetPasswordParams{UserID: p.User.ID, Hash: hash}); err != nil {
			return fmt.Errorf("store the password: %w", err)
		}
		return audit.Record(ctx, q, &audit.Entry{ActorID: &p.User.ID, IP: ip, Action: audit.ActionPasswordSet, TargetType: audit.TargetUser, TargetID: p.User.ID.String()})
	})
}

// RemovePassword removes an account's password unless it is its last
// sign-in method; two-factor (which protects password sign-ins) goes with
// it. Needs a recent sign-in (checked by the caller).
func (a *Accounts) RemovePassword(ctx context.Context, p *auth.Principal, ip *netip.Addr) error {
	return a.store.InTx(ctx, func(q *store.Queries) error {
		if _, err := q.LockUser(ctx, p.User.ID); err != nil {
			return fmt.Errorf("lock the user: %w", err)
		}
		n, err := countMethods(ctx, q, p.User.ID)
		if err != nil {
			return err
		}
		if _, err := q.GetPassword(ctx, p.User.ID); store.IsNotFound(err) {
			return apperr.NotFound("this account has no password")
		} else if err != nil {
			return fmt.Errorf("read the password: %w", err)
		}
		if n <= 1 {
			return ErrLastMethod
		}
		if _, err := q.DeletePassword(ctx, p.User.ID); err != nil {
			return fmt.Errorf("remove the password: %w", err)
		}
		if err := removeTwoFactor(ctx, q, p.User.ID); err != nil {
			return err
		}
		// Sessions signed in with the password must not outlive it.
		if err := endOtherSessions(ctx, q, p.User.ID, p.CredentialID); err != nil {
			return err
		}
		// A reset link sent earlier must not bring the password back.
		if err := q.InvalidateEmailTokens(ctx, store.InvalidateEmailTokensParams{Email: p.User.Email, Purpose: purposeReset}); err != nil {
			return fmt.Errorf("retire reset links: %w", err)
		}
		return audit.Record(ctx, q, &audit.Entry{ActorID: &p.User.ID, IP: ip, Action: audit.ActionPasswordRemove, TargetType: audit.TargetUser, TargetID: p.User.ID.String()})
	})
}

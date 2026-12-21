package identity

import (
	"context"
	"fmt"
	"net/netip"
	"uuid"

	"github.com/the-asmit/nook/internal/password"
	"github.com/the-asmit/nook/internal/ratelimit"
	"github.com/the-asmit/nook/internal/store"
)

// PasswordSignIn is the outcome of a correct email and password: signed
// in, or a second factor to enter first (Pending is its ID for a cookie).
type PasswordSignIn struct {
	Result  *SignInResult
	Pending string
}

// SignInWithPassword checks an email and password. A wrong address and a
// wrong password look alike (same answer, same time) and both add to the
// account's and the client's delays.
func (a *Accounts) SignInWithPassword(ctx context.Context, rawEmail, pw, returnTo string, meta RequestMeta) (PasswordSignIn, error) {
	user, err := a.passwordStep(ctx, rawEmail, pw, meta.IP)
	if err != nil {
		return PasswordSignIn{}, err
	}
	on, err := a.twoFactorOn(ctx, user.ID)
	if err != nil {
		return PasswordSignIn{}, err
	}
	if on {
		id, pendingErr := a.beginPending(ctx, user.ID, returnTo, pendingSignIn)
		return PasswordSignIn{Pending: id}, pendingErr
	}
	settings, err := a.store.GetInstanceSettings(ctx)
	if err != nil {
		return PasswordSignIn{}, fmt.Errorf("read settings: %w", err)
	}
	res, err := a.signInUser(ctx, user, settings.RequireTwoFactor, meta)
	return PasswordSignIn{Result: &res}, err
}

// passwordStep checks the first factor, with the delays and the audit of
// failures, and refuses disabled accounts.
func (a *Accounts) passwordStep(ctx context.Context, rawEmail, pw string, ip *netip.Addr) (*store.User, error) {
	email, err := normalizeEmail(rawEmail)
	if err != nil {
		if busy := password.VerifyNothing(pw); busy != nil {
			return nil, busy
		}
		return nil, ErrBadCredentials
	}
	accountKey := ratelimit.EmailKey(email)
	if waitErr := a.attempt(ctx, backoffAccount, accountKey); waitErr != nil {
		return nil, waitErr
	}
	if ip != nil {
		if waitErr := a.checkWait(ctx, backoffIP, ip.String()); waitErr != nil {
			return nil, waitErr
		}
	}
	user, ok, err := a.checkPassword(ctx, email, pw)
	if err != nil {
		return nil, err
	}
	if !ok {
		// The account's attempt is already counted; the client's is counted
		// now (a burst from one client is bounded by the account's count).
		if ip != nil {
			if failErr := a.fail(ctx, backoffIP, ip.String()); failErr != nil {
				return nil, failErr
			}
		}
		if user != nil {
			a.auditFailure(ctx, user.ID, ip, map[string]any{"method": MethodPassword})
		}
		return nil, ErrBadCredentials
	}
	a.succeed(ctx, backoffAccount, accountKey)
	if err := a.store.TouchPassword(ctx, user.ID); err != nil {
		// Only the "last used" shown on the Account page is affected.
		a.logger.WarnContext(ctx, "record the password's use", "user_id", user.ID.String(), "error", err.Error())
	}
	if user.DisabledAt != nil {
		return nil, ErrUserDisabled
	}
	return user, nil
}

// twoFactorOn reports whether a user's two-factor is on.
func (a *Accounts) twoFactorOn(ctx context.Context, userID uuid.UUID) (bool, error) {
	tf, err := a.store.GetTwoFactor(ctx, userID)
	if store.IsNotFound(err) {
		return false, nil
	}
	if err != nil {
		return false, fmt.Errorf("read two-factor: %w", err)
	}
	return tf.EnabledAt != nil, nil
}

// checkPassword verifies pw for the account with email, upgrading an old
// hash. Without an account or a password it spends the same time.
func (a *Accounts) checkPassword(ctx context.Context, email, pw string) (*store.User, bool, error) {
	user, err := a.store.GetUserByEmail(ctx, email)
	if store.IsNotFound(err) {
		// The same queries and hashing as for an account, so the time taken
		// does not tell whether the address has one.
		if _, lookupErr := a.store.GetPassword(ctx, uuid.UUID{}); lookupErr != nil && !store.IsNotFound(lookupErr) {
			return nil, false, fmt.Errorf("read the password: %w", lookupErr)
		}
		if busy := password.VerifyNothing(pw); busy != nil {
			return nil, false, busy
		}
		return nil, false, nil
	}
	if err != nil {
		return nil, false, fmt.Errorf("look up the account: %w", err)
	}
	stored, err := a.store.GetPassword(ctx, user.ID)
	if store.IsNotFound(err) {
		if busy := password.VerifyNothing(pw); busy != nil {
			return nil, false, busy
		}
		return &user, false, nil
	}
	if err != nil {
		return nil, false, fmt.Errorf("read the password: %w", err)
	}
	ok, rehash, err := password.Verify(pw, stored.Hash)
	if err != nil {
		// A stored hash Nook cannot read is corruption, not a wrong password.
		return nil, false, fmt.Errorf("verify the password of user %s: %w", user.ID, err)
	}
	if !ok {
		return &user, false, nil
	}
	if rehash {
		// The sign-in succeeds either way; the upgrade is tried again next time.
		h, hashErr := password.Hash(pw)
		if hashErr == nil {
			_, hashErr = a.store.UpgradePasswordHash(ctx, store.UpgradePasswordHashParams{UserID: user.ID, NewHash: h, OldHash: stored.Hash})
		}
		if hashErr != nil {
			a.logger.WarnContext(ctx, "upgrade a password hash", "user_id", user.ID.String(), "error", hashErr.Error())
		}
	}
	return &user, true, nil
}

// signInUser finishes a password sign-in (both factors done).
func (a *Accounts) signInUser(ctx context.Context, user *store.User, twoFactorSetup bool, meta RequestMeta) (SignInResult, error) {
	var res SignInResult
	err := a.store.InTx(ctx, func(q *store.Queries) error {
		u, err := q.RecordUserSignIn(ctx, store.RecordUserSignInParams{ID: user.ID, Email: user.Email, Name: user.Name,
			AvatarUrl: user.AvatarUrl, GrantInstanceAdmin: a.policy.IsBootstrapAdmin(user.Email)})
		if err != nil {
			return fmt.Errorf("record the sign-in: %w", err)
		}
		if u.IsInstanceAdmin && !user.IsInstanceAdmin {
			if grantErr := recordAdminGrant(ctx, q, &u, meta.IP); grantErr != nil {
				return grantErr
			}
		}
		res, err = a.finish(ctx, q, &u, false, MethodPassword, twoFactorSetup, meta)
		return err
	})
	return res, err
}

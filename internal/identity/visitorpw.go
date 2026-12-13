package identity

import (
	"context"
	"fmt"
	"net/netip"
	"uuid"

	"github.com/the-asmit/nook/internal/apperr"
	"github.com/the-asmit/nook/internal/store"
)

// ErrSetUpTwoFactorFirst means the installation requires two-factor for
// password accounts and this one has none yet: it must be set up in Nook
// before the account opens apps.
var ErrSetUpTwoFactorFirst = apperr.Conflict("two_factor_setup_required", "set up two-factor in Nook first")

// VisitorPassword is a correct email and password at the auth host: the
// verified address to sign in with, or a second factor to enter first.
type VisitorPassword struct {
	Identity Identity
	Pending  string
}

// PasswordIssuer is the issuer of visitor sessions made with a Nook
// account's password; their subject is the user ID.
const PasswordIssuer = "nook:password"

// passwordIdentity is how an auth-host sign-in with a password appears in
// the visitor session.
func passwordIdentity(email, userID string) Identity {
	return Identity{Method: MethodPassword, Issuer: PasswordIssuer, Subject: userID, Email: email, EmailVerified: true}
}

// revokeVisitorSessions ends the app sessions userID signed in to with its
// password.
func revokeVisitorSessions(ctx context.Context, q *store.Queries, userID uuid.UUID) error {
	if _, err := q.RevokeAccountVisitorSessions(ctx, store.RevokeAccountVisitorSessionsParams{Issuer: PasswordIssuer, Subject: userID.String()}); err != nil {
		return fmt.Errorf("end app sessions: %w", err)
	}
	if err := q.RevokeAccountVisitorCodes(ctx, store.RevokeAccountVisitorCodesParams{Issuer: PasswordIssuer, Subject: userID.String()}); err != nil {
		return fmt.Errorf("retire app sign-in codes: %w", err)
	}
	return nil
}

// VisitorSignInWithPassword checks a Nook account's email and password for
// signing in to apps (it creates no Nook session).
func (a *Accounts) VisitorSignInWithPassword(ctx context.Context, rawEmail, pw, returnTo string, ip *netip.Addr) (VisitorPassword, error) {
	user, err := a.passwordStep(ctx, rawEmail, pw, ip)
	if err != nil {
		return VisitorPassword{}, err
	}
	on, err := a.twoFactorOn(ctx, user.ID)
	if err != nil {
		return VisitorPassword{}, err
	}
	if on {
		id, pendingErr := a.beginPending(ctx, user.ID, returnTo, pendingVisitor)
		return VisitorPassword{Pending: id}, pendingErr
	}
	settings, err := a.store.GetInstanceSettings(ctx)
	if err != nil {
		return VisitorPassword{}, err
	}
	if settings.RequireTwoFactor {
		return VisitorPassword{}, ErrSetUpTwoFactorFirst
	}
	return VisitorPassword{Identity: passwordIdentity(user.Email, user.ID.String())}, nil
}

// VisitorCompleteTwoFactor checks the second factor of an auth-host
// sign-in and returns the identity and where to go on.
func (a *Accounts) VisitorCompleteTwoFactor(ctx context.Context, pendingID, code string, ip *netip.Addr) (Identity, string, error) {
	user, p, err := a.secondFactor(ctx, pendingID, code, pendingVisitor, ip)
	if err != nil {
		return Identity{}, "", err
	}
	return passwordIdentity(user.Email, user.ID.String()), p.ReturnTo, nil
}

package auth

import (
	"context"
	"errors"
	"time"
	"uuid"

	"github.com/the-asmit/nook/internal/store"
)

// Method says how a request was authenticated.
type Method string

// Authentication methods.
const (
	MethodSession Method = "session"
	MethodToken   Method = "token"
)

// Principal is the authenticated caller of a request.
type Principal struct {
	User   store.User
	Method Method
	// CredentialID is the session ID or API token ID that authenticated
	// the request, so logout can revoke exactly that credential.
	CredentialID uuid.UUID
	// CredentialExpiresAt is when the API token that authenticated the
	// request expires (nil for sessions and tokens that never expire).
	CredentialExpiresAt *time.Time
	// CSRFToken is set for session-authenticated requests; state-changing
	// requests must echo it back.
	CSRFToken string
	// SignedInAt is when the session's sign-in happened (sessions are new
	// at every sign-in), for actions that need a recent one.
	SignedInAt time.Time
	// SignInMethod is how the session signed in (password, google, ...).
	SignInMethod string
	// TwoFactorSetup means the session may only set up two-factor: the
	// installation requires it and the account has none yet.
	TwoFactorSetup bool
}

// RecentSignIn is how long after signing in a session may link or unlink
// sign-in methods, turn off two-factor and approve a device's sign-in.
const RecentSignIn = 10 * time.Minute

// SignedInRecently reports whether the caller signed in within
// RecentSignIn (API tokens never count: they are not a fresh sign-in).
func (p *Principal) SignedInRecently(now time.Time) bool {
	return p.Method == MethodSession && now.Sub(p.SignedInAt) <= RecentSignIn
}

// ErrInvalidCredentials means credentials were presented but are unknown,
// expired, revoked or belong to a disabled user. Callers must not reveal
// which of these applies.
var ErrInvalidCredentials = errors.New("invalid or expired credentials")

type principalKey struct{}

// WithPrincipal returns a context carrying p.
func WithPrincipal(ctx context.Context, p *Principal) context.Context {
	return context.WithValue(ctx, principalKey{}, p)
}

// PrincipalFrom returns the principal stored in ctx, if any.
func PrincipalFrom(ctx context.Context) (*Principal, bool) {
	p, ok := ctx.Value(principalKey{}).(*Principal)
	return p, ok && p != nil
}

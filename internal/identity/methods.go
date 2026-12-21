package identity

import (
	"context"
	"fmt"
	"net/netip"
	"time"
	"uuid"

	"github.com/the-asmit/nook/internal/apperr"
	"github.com/the-asmit/nook/internal/audit"
	"github.com/the-asmit/nook/internal/store"
)

// Errors of linking and unlinking.
var (
	// ErrIdentityInUse means the provider account already signs in to a
	// different Nook account; it is never moved silently.
	ErrIdentityInUse = apperr.Conflict("identity_in_use", "this sign-in belongs to a different Nook account")
	// ErrLastMethod means removing the method would leave no way to sign in.
	ErrLastMethod = apperr.Conflict("last_sign_in_method", "this is your only way to sign in; add another one first")
)

// MethodInfo is one way a user can sign in.
type MethodInfo struct {
	// ID is the identity's ID ("" for the password).
	ID       string
	Method   string
	Email    string
	LinkedAt time.Time
	LastUsed *time.Time
}

// Methods lists a user's sign-in methods: the password first, then the
// identities in the order they were linked.
func (s *Service) Methods(ctx context.Context, userID uuid.UUID) ([]MethodInfo, error) {
	var out []MethodInfo
	pw, err := s.store.GetPassword(ctx, userID)
	switch {
	case err == nil:
		user, userErr := s.store.GetUser(ctx, userID)
		if userErr != nil {
			return nil, fmt.Errorf("read the user: %w", userErr)
		}
		out = append(out, MethodInfo{Method: MethodPassword, Email: user.Email, LinkedAt: pw.CreatedAt, LastUsed: pw.LastUsedAt})
	case !store.IsNotFound(err):
		return nil, fmt.Errorf("read the password: %w", err)
	}
	ids, err := s.store.ListUserIdentities(ctx, userID)
	if err != nil {
		return nil, fmt.Errorf("list identities: %w", err)
	}
	for i := range ids {
		out = append(out, MethodInfo{ID: ids[i].ID.String(), Method: ids[i].Method, Email: ids[i].Email, LinkedAt: ids[i].CreatedAt, LastUsed: ids[i].LastUsedAt})
	}
	return out, nil
}

// Link adds a provider identity to a signed-in user's account. The
// identity's email need not match the account's (the identity is the
// provider and subject), but the provider must have verified it.
func (s *Service) Link(ctx context.Context, userID uuid.UUID, ident *Identity, ip *netip.Addr) error {
	id, err := cleanIdentity(ident)
	if err != nil {
		return err
	}
	return s.store.InTx(ctx, func(q *store.Queries) error {
		owner, err := q.GetUserByIdentity(ctx, store.GetUserByIdentityParams{Issuer: id.Issuer, Subject: id.Subject})
		switch {
		case err == nil && owner.ID == userID:
			return nil // linked already
		case err == nil:
			return ErrIdentityInUse
		case !store.IsNotFound(err):
			return fmt.Errorf("look up the identity: %w", err)
		}
		created, err := q.CreateIdentity(ctx, store.CreateIdentityParams{
			UserID: userID, Method: id.Method, Issuer: id.Issuer, Subject: id.Subject, Email: id.Email,
		})
		if store.IsUniqueViolation(err, "user_identities_key") {
			return ErrIdentityInUse // linked by someone else a moment ago
		}
		if err != nil {
			return fmt.Errorf("link the identity: %w", err)
		}
		return audit.Record(ctx, q, &audit.Entry{
			ActorID: &userID, IP: ip, Action: audit.ActionIdentityLink, TargetType: audit.TargetIdentity, TargetID: created.ID.String(),
			Metadata: map[string]any{"method": id.Method, "email": id.Email},
		})
	})
}

// Unlink removes one of a user's identities, unless it is their last
// sign-in method, and ends the user's other sessions (keep is the
// caller's), so none opened with that identity outlives it. The user row
// is locked so two unlinks at once cannot both pass the check.
func (s *Service) Unlink(ctx context.Context, userID, identityID, keep uuid.UUID, ip *netip.Addr) error {
	return s.store.InTx(ctx, func(q *store.Queries) error {
		if _, err := q.LockUser(ctx, userID); err != nil {
			return fmt.Errorf("lock the user: %w", err)
		}
		n, err := countMethods(ctx, q, userID)
		if err != nil {
			return err
		}
		ids, err := q.ListUserIdentities(ctx, userID)
		if err != nil {
			return fmt.Errorf("list identities: %w", err)
		}
		found := false
		for i := range ids {
			found = found || ids[i].ID == identityID
		}
		if !found {
			return apperr.NotFound("sign-in method not found")
		}
		if n <= 1 {
			return ErrLastMethod
		}
		removed, err := q.DeleteUserIdentity(ctx, store.DeleteUserIdentityParams{ID: identityID, UserID: userID})
		if err != nil {
			return fmt.Errorf("unlink the identity: %w", err)
		}
		if err := endOtherSessions(ctx, q, userID, keep); err != nil {
			return err
		}
		return audit.Record(ctx, q, &audit.Entry{
			ActorID: &userID, IP: ip, Action: audit.ActionIdentityUnlink, TargetType: audit.TargetIdentity, TargetID: removed.ID.String(),
			Metadata: map[string]any{"method": removed.Method, "email": removed.Email},
		})
	})
}

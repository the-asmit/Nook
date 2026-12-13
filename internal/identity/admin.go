package identity

import (
	"context"
	"fmt"
	"slices"
	"uuid"

	"github.com/the-asmit/nook/internal/apperr"
	"github.com/the-asmit/nook/internal/audit"
	"github.com/the-asmit/nook/internal/store"
)

// Admin implements the instance administrators' user management.
type Admin struct {
	store *store.Store
}

// NewAdmin returns the user administration service.
func NewAdmin(s *store.Store) *Admin {
	return &Admin{store: s}
}

// ListUsers lists users ordered by email, optionally only one email.
func (a *Admin) ListUsers(ctx context.Context, afterEmail, email string, limit int32) ([]store.User, error) {
	users, err := a.store.ListUsers(ctx, store.ListUsersParams{AfterEmail: afterEmail, EmailFilter: email, RowLimit: limit})
	if err != nil {
		return nil, fmt.Errorf("list users: %w", err)
	}
	return users, nil
}

// UserSignIn is how one user signs in, as admins see it.
type UserSignIn struct {
	// Methods are password, google, github, oidc, sorted by name.
	Methods []string
	// TwoFactor says whether the password sign-ins need a code.
	TwoFactor bool
}

// SignInMethods returns how each listed user signs in.
func (a *Admin) SignInMethods(ctx context.Context, users []store.User) (map[uuid.UUID]UserSignIn, error) {
	ids := make([]uuid.UUID, len(users))
	for i := range users {
		ids[i] = users[i].ID
	}
	rows, err := a.store.ListIdentityMethodsForUsers(ctx, ids)
	if err != nil {
		return nil, fmt.Errorf("list sign-in methods: %w", err)
	}
	withCodes, err := a.store.ListTwoFactorUsers(ctx, ids)
	if err != nil {
		return nil, fmt.Errorf("list two-factor users: %w", err)
	}
	out := map[uuid.UUID]UserSignIn{}
	for _, r := range rows {
		s := out[r.UserID]
		if !slices.Contains(s.Methods, r.Method) {
			s.Methods = append(s.Methods, r.Method)
		}
		out[r.UserID] = s
	}
	for _, id := range withCodes {
		s := out[id]
		s.TwoFactor = true
		out[id] = s
	}
	return out, nil
}

// Settings are the installation-wide sign-in settings.
type Settings struct {
	OpenSignup       bool
	RequireTwoFactor bool
}

// Settings returns the sign-in settings.
func (a *Admin) Settings(ctx context.Context) (Settings, error) {
	s, err := a.store.GetInstanceSettings(ctx)
	if err != nil {
		return Settings{}, fmt.Errorf("read settings: %w", err)
	}
	return Settings{OpenSignup: s.OpenSignup, RequireTwoFactor: s.RequireTwoFactor}, nil
}

// UpdateSettings changes the sign-in settings (instance admins), audited
// with what changed.
func (a *Admin) UpdateSettings(ctx context.Context, actor audit.Actor, next Settings) (Settings, error) {
	err := a.store.InTx(ctx, func(q *store.Queries) error {
		before, err := q.GetInstanceSettings(ctx)
		if err != nil {
			return fmt.Errorf("read settings: %w", err)
		}
		if _, err := q.UpdateInstanceSettings(ctx, store.UpdateInstanceSettingsParams{
			OpenSignup: next.OpenSignup, RequireTwoFactor: next.RequireTwoFactor, UpdatedBy: &actor.UserID,
		}); err != nil {
			return fmt.Errorf("update settings: %w", err)
		}
		changed := map[string]any{}
		if before.OpenSignup != next.OpenSignup {
			changed["open_signup"] = next.OpenSignup
		}
		if before.RequireTwoFactor != next.RequireTwoFactor {
			changed["require_two_factor"] = next.RequireTwoFactor
		}
		if len(changed) == 0 {
			return nil
		}
		return audit.Record(ctx, q, &audit.Entry{ActorID: &actor.UserID, IP: actor.IP, Action: audit.ActionSettingsUpdate,
			TargetType: audit.TargetSettings, Metadata: changed})
	})
	return next, err
}

// SetDisabled disables or re-enables a user. Disabling revokes every
// session and API token of the user in the same transaction, so access
// ends immediately; re-enabling does not resurrect them. An admin cannot
// disable themselves, and the last enabled instance admin cannot be
// disabled.
func (a *Admin) SetDisabled(ctx context.Context, actor audit.Actor, target uuid.UUID, disabled bool) (store.User, error) {
	var out store.User
	err := a.store.InTx(ctx, func(q *store.Queries) error {
		if err := q.LockUserAdministration(ctx); err != nil {
			return fmt.Errorf("lock user administration: %w", err)
		}
		u, err := q.LockUser(ctx, target)
		if store.IsNotFound(err) {
			return apperr.NotFound("user not found")
		}
		if err != nil {
			return fmt.Errorf("lock user: %w", err)
		}
		if disabled {
			if u.ID == actor.UserID {
				return apperr.Conflict("cannot_disable_self", "you cannot disable your own account")
			}
			if u.IsInstanceAdmin && u.DisabledAt == nil {
				admins, countErr := q.CountEnabledInstanceAdmins(ctx)
				if countErr != nil {
					return fmt.Errorf("count admins: %w", countErr)
				}
				if admins <= 1 {
					return apperr.Conflict("last_instance_admin", "the last instance administrator cannot be disabled")
				}
			}
		}
		if out, err = q.SetUserDisabled(ctx, store.SetUserDisabledParams{ID: target, Disabled: disabled}); err != nil {
			return fmt.Errorf("update user: %w", err)
		}
		meta := map[string]any{"email": u.Email}
		action := audit.ActionUserEnable
		if disabled {
			action = audit.ActionUserDisable
			sessions, err := q.RevokeUserSessions(ctx, target)
			if err != nil {
				return fmt.Errorf("revoke sessions: %w", err)
			}
			tokens, err := q.RevokeUserAPITokens(ctx, target)
			if err != nil {
				return fmt.Errorf("revoke tokens: %w", err)
			}
			if err := revokeVisitorSessions(ctx, q, target); err != nil {
				return err
			}
			meta["revoked_sessions"], meta["revoked_tokens"] = sessions, tokens
		}
		return audit.Record(ctx, q, &audit.Entry{
			ActorID: &actor.UserID, IP: actor.IP, Action: action, TargetType: audit.TargetUser, TargetID: target.String(), Metadata: meta,
		})
	})
	return out, err
}

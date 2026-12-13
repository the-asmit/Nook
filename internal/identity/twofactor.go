package identity

import (
	"context"
	"fmt"
	"net/netip"
	"uuid"

	"rsc.io/qr"

	"github.com/the-asmit/nook/internal/apperr"
	"github.com/the-asmit/nook/internal/audit"
	"github.com/the-asmit/nook/internal/auth"
	"github.com/the-asmit/nook/internal/secrets"
	"github.com/the-asmit/nook/internal/store"
	"github.com/the-asmit/nook/internal/totp"
)

// Two-factor errors.
var (
	ErrTwoFactorOn       = apperr.Conflict("two_factor_enabled", "two-factor is already on")
	ErrTwoFactorOff      = apperr.Conflict("two_factor_disabled", "two-factor is not on")
	ErrTwoFactorRequired = apperr.Conflict("two_factor_required", "this installation requires two-factor for password accounts")
	ErrWrongCode         = apperr.Invalid("wrong_code", "that code is not right; check the time on your device and try the newest code")
	ErrNoPassword        = apperr.Conflict("no_password", "two-factor protects password sign-ins; add a password first")
)

// TwoFactorStatus is what the account page shows.
type TwoFactorStatus struct {
	Enabled       bool
	RecoveryCodes int64
}

// TwoFactorSetup is a new secret to scan or type into an authenticator.
type TwoFactorSetup struct {
	// Key is the secret for typing in (base32).
	Key string
	// URI is the otpauth:// address, QR the QR code's rows of modules
	// ("1" dark, "0" light) for drawing it.
	URI string
	QR  []string
}

// TwoFactor reports whether a user's two-factor is on.
func (a *Accounts) TwoFactor(ctx context.Context, userID uuid.UUID) (TwoFactorStatus, error) {
	tf, err := a.store.GetTwoFactor(ctx, userID)
	if store.IsNotFound(err) || (err == nil && tf.EnabledAt == nil) {
		return TwoFactorStatus{}, nil
	}
	if err != nil {
		return TwoFactorStatus{}, fmt.Errorf("read two-factor: %w", err)
	}
	n, err := a.store.CountUnusedRecoveryCodes(ctx, userID)
	if err != nil {
		return TwoFactorStatus{}, fmt.Errorf("count recovery codes: %w", err)
	}
	return TwoFactorStatus{Enabled: true, RecoveryCodes: n}, nil
}

// BeginTwoFactor starts setting up two-factor with a fresh secret, sealed
// with the master key; it replaces an unfinished setup.
func (a *Accounts) BeginTwoFactor(ctx context.Context, user *store.User) (TwoFactorSetup, error) {
	if _, err := a.store.GetPassword(ctx, user.ID); store.IsNotFound(err) {
		return TwoFactorSetup{}, ErrNoPassword
	} else if err != nil {
		return TwoFactorSetup{}, fmt.Errorf("read the password: %w", err)
	}
	if st, err := a.TwoFactor(ctx, user.ID); err != nil {
		return TwoFactorSetup{}, err
	} else if st.Enabled {
		return TwoFactorSetup{}, ErrTwoFactorOn
	}
	secret, err := totp.NewSecret()
	if err != nil {
		return TwoFactorSetup{}, err
	}
	sealed, version, err := a.Keyring.Seal(secrets.TwoFactorAAD(user.ID), secret)
	if err != nil {
		return TwoFactorSetup{}, fmt.Errorf("seal the secret: %w", err)
	}
	if storeErr := a.store.BeginTwoFactor(ctx, store.BeginTwoFactorParams{UserID: user.ID, Secret: sealed, KeyVersion: int32(version)}); storeErr != nil { //nolint:gosec // G115: key versions are small.
		return TwoFactorSetup{}, fmt.Errorf("store the secret: %w", storeErr)
	}
	uri := totp.URI(secret, "Nook", user.Email)
	code, err := qr.Encode(uri, qr.M)
	if err != nil {
		return TwoFactorSetup{}, fmt.Errorf("make the QR code: %w", err)
	}
	rows := make([]string, code.Size)
	for y := range code.Size {
		b := make([]byte, code.Size)
		for x := range code.Size {
			b[x] = '0'
			if code.Black(x, y) {
				b[x] = '1'
			}
		}
		rows[y] = string(b)
	}
	return TwoFactorSetup{Key: totp.EncodeSecret(secret), URI: uri, QR: rows}, nil
}

// secret opens a user's sealed TOTP secret.
func (a *Accounts) secret(tf *store.UserTwoFactor) ([]byte, error) {
	s, err := a.Keyring.Open(int(tf.KeyVersion), secrets.TwoFactorAAD(tf.UserID), tf.Secret)
	if err != nil {
		return nil, fmt.Errorf("open the two-factor secret: %w", err)
	}
	return s, nil
}

// EnableTwoFactor turns two-factor on once a code from the new secret is
// right, and returns the recovery codes (shown once, stored hashed). A
// session limited to setting up two-factor becomes a normal one.
func (a *Accounts) EnableTwoFactor(ctx context.Context, userID, sessionID uuid.UUID, code string, ip *netip.Addr) ([]string, error) {
	key := "setup:" + userKey(userID)
	if err := a.attempt(ctx, backoffCode, key); err != nil {
		return nil, err
	}
	tf, err := a.store.GetTwoFactor(ctx, userID)
	if store.IsNotFound(err) {
		return nil, apperr.Conflict("no_setup", "start setting up two-factor first")
	}
	if err != nil {
		return nil, fmt.Errorf("read two-factor: %w", err)
	}
	if tf.EnabledAt != nil {
		return nil, ErrTwoFactorOn
	}
	secret, err := a.secret(&tf)
	if err != nil {
		return nil, err
	}
	step, ok := totp.Verify(secret, code, a.Now(), 0)
	if !ok {
		return nil, ErrWrongCode
	}
	codes, err := totp.NewRecoveryCodes()
	if err != nil {
		return nil, err
	}
	txErr := a.store.InTx(ctx, func(q *store.Queries) error {
		if _, err := q.EnableTwoFactor(ctx, store.EnableTwoFactorParams{UserID: userID, Step: step, Secret: tf.Secret}); store.IsNotFound(err) {
			return ErrTwoFactorOn
		} else if err != nil {
			return fmt.Errorf("turn two-factor on: %w", err)
		}
		if err := storeRecoveryCodes(ctx, q, userID, codes); err != nil {
			return err
		}
		if err := q.RevokeLimitedSessions(ctx, store.RevokeLimitedSessionsParams{UserID: userID, Keep: sessionID}); err != nil {
			return fmt.Errorf("end other limited sessions: %w", err)
		}
		if err := q.FinishTwoFactorSetup(ctx, store.FinishTwoFactorSetupParams{SessionID: sessionID, UserID: userID}); err != nil {
			return fmt.Errorf("lift the setup limit: %w", err)
		}
		return audit.Record(ctx, q, &audit.Entry{ActorID: &userID, IP: ip, Action: audit.ActionTwoFactorEnable, TargetType: audit.TargetUser, TargetID: userID.String()})
	})
	if txErr != nil {
		return nil, txErr
	}
	a.succeed(ctx, backoffCode, key)
	return codes, nil
}

func storeRecoveryCodes(ctx context.Context, q *store.Queries, userID uuid.UUID, codes []string) error {
	if err := q.DeleteRecoveryCodes(ctx, userID); err != nil {
		return fmt.Errorf("remove old recovery codes: %w", err)
	}
	for _, c := range codes {
		if err := q.CreateRecoveryCode(ctx, store.CreateRecoveryCodeParams{UserID: userID, CodeHash: totp.HashRecoveryCode(c)}); err != nil {
			return fmt.Errorf("store a recovery code: %w", err)
		}
	}
	return nil
}

// RenewRecoveryCodes replaces a user's recovery codes (the old ones stop
// working). Needs a recent sign-in (checked by the caller).
func (a *Accounts) RenewRecoveryCodes(ctx context.Context, userID uuid.UUID, ip *netip.Addr) ([]string, error) {
	if st, err := a.TwoFactor(ctx, userID); err != nil {
		return nil, err
	} else if !st.Enabled {
		return nil, ErrTwoFactorOff
	}
	codes, err := totp.NewRecoveryCodes()
	if err != nil {
		return nil, err
	}
	txErr := a.store.InTx(ctx, func(q *store.Queries) error {
		if err := storeRecoveryCodes(ctx, q, userID, codes); err != nil {
			return err
		}
		return audit.Record(ctx, q, &audit.Entry{ActorID: &userID, IP: ip, Action: audit.ActionRecoveryCodesRenew, TargetType: audit.TargetUser, TargetID: userID.String()})
	})
	return codes, txErr
}

// DisableTwoFactor turns two-factor off, unless the installation requires
// it. Needs a recent sign-in (checked by the caller).
func (a *Accounts) DisableTwoFactor(ctx context.Context, p *auth.Principal, ip *netip.Addr) error {
	settings, err := a.store.GetInstanceSettings(ctx)
	if err != nil {
		return fmt.Errorf("read settings: %w", err)
	}
	if settings.RequireTwoFactor {
		return ErrTwoFactorRequired
	}
	return a.store.InTx(ctx, func(q *store.Queries) error {
		tf, err := q.GetTwoFactor(ctx, p.User.ID)
		if store.IsNotFound(err) || (err == nil && tf.EnabledAt == nil) {
			return ErrTwoFactorOff
		}
		if err != nil {
			return fmt.Errorf("read two-factor: %w", err)
		}
		if err := removeTwoFactor(ctx, q, p.User.ID); err != nil {
			return err
		}
		return audit.Record(ctx, q, &audit.Entry{ActorID: &p.User.ID, IP: ip, Action: audit.ActionTwoFactorDisable, TargetType: audit.TargetUser, TargetID: p.User.ID.String()})
	})
}

func removeTwoFactor(ctx context.Context, q *store.Queries, userID uuid.UUID) error {
	if _, err := q.DeleteTwoFactor(ctx, userID); err != nil {
		return fmt.Errorf("remove two-factor: %w", err)
	}
	if err := q.DeleteRecoveryCodes(ctx, userID); err != nil {
		return fmt.Errorf("remove recovery codes: %w", err)
	}
	return nil
}

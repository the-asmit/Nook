package identity

import (
	"context"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net/netip"
	"time"
	"uuid"

	goredis "github.com/redis/go-redis/v9"

	"github.com/the-asmit/nook/internal/audit"
	"github.com/the-asmit/nook/internal/auth"
	"github.com/the-asmit/nook/internal/store"
	"github.com/the-asmit/nook/internal/totp"
)

// PendingTTL is how long someone may take to enter their second factor.
const PendingTTL = 5 * time.Minute

// PendingCookie binds a pending second factor to the browser.
const PendingCookie = "nook_2fa"

// ErrPendingNotFound means the second-factor step expired or was started
// in another browser.
var ErrPendingNotFound = errors.New("the sign-in expired; sign in again")

// Pending purposes: what a completed second factor leads to.
const (
	pendingSignIn  = "signin"
	pendingVisitor = "visitor"
)

// pending is a correct password waiting for its second factor.
type pending struct {
	UserID   string `json:"user_id"`
	ReturnTo string `json:"return_to"`
	// Purpose keeps an auth-host step from completing a Nook sign-in, and
	// the other way round.
	Purpose string `json:"purpose"`
	// PasswordAt is when the password was last set: a step started with a
	// password that has since been changed, reset or removed cannot finish.
	PasswordAt time.Time `json:"password_at"`
}

func pendingKey(id string) string { return "nook:2fa:" + hex.EncodeToString(auth.Hash(id)) }

// beginPending records a correct password and returns the ID for the
// cookie; no session exists until the second factor is right.
func (a *Accounts) beginPending(ctx context.Context, userID uuid.UUID, returnTo, purpose string) (string, error) {
	stored, err := a.store.GetPassword(ctx, userID)
	if err != nil {
		return "", fmt.Errorf("read the password: %w", err)
	}
	id := auth.NewSecret()
	data, err := json.Marshal(pending{UserID: userID.String(), ReturnTo: auth.SafeReturnPath(returnTo), Purpose: purpose,
		PasswordAt: stored.UpdatedAt})
	if err != nil {
		return "", fmt.Errorf("encode the pending sign-in: %w", err)
	}
	if err := a.Redis.Set(ctx, pendingKey(id), data, PendingTTL).Err(); err != nil {
		return "", fmt.Errorf("store the pending sign-in: %w", err)
	}
	return id, nil
}

func (a *Accounts) loadPending(ctx context.Context, id, purpose string) (pending, uuid.UUID, error) {
	if !auth.LooksLikeSecret(id) {
		return pending{}, uuid.UUID{}, ErrPendingNotFound
	}
	data, err := a.Redis.Get(ctx, pendingKey(id)).Bytes()
	if errors.Is(err, goredis.Nil) {
		return pending{}, uuid.UUID{}, ErrPendingNotFound
	}
	if err != nil {
		return pending{}, uuid.UUID{}, fmt.Errorf("load the pending sign-in: %w", err)
	}
	var p pending
	if decodeErr := json.Unmarshal(data, &p); decodeErr != nil {
		return pending{}, uuid.UUID{}, fmt.Errorf("decode the pending sign-in: %w", decodeErr)
	}
	userID, err := uuid.Parse(p.UserID)
	if err != nil || p.Purpose != purpose {
		return pending{}, uuid.UUID{}, ErrPendingNotFound
	}
	return p, userID, nil
}

// PendingExists reports whether a Nook sign-in's second-factor step is
// waiting (visitor true: an auth-host sign-in's). An error means it could
// not be read, which is not the same as expired.
func (a *Accounts) PendingExists(ctx context.Context, id string, visitor bool) (bool, error) {
	purpose := pendingSignIn
	if visitor {
		purpose = pendingVisitor
	}
	_, _, err := a.loadPending(ctx, id, purpose)
	if errors.Is(err, ErrPendingNotFound) {
		return false, nil
	}
	return err == nil, err
}

// CompleteTwoFactor checks the second factor (a TOTP code, or one of the
// recovery codes) of a pending sign-in and signs in. Wrong codes add to
// the account's delays; a TOTP code works for one sign-in only.
func (a *Accounts) CompleteTwoFactor(ctx context.Context, pendingID, code string, meta RequestMeta) (SignInResult, string, error) {
	user, p, err := a.secondFactor(ctx, pendingID, code, pendingSignIn, meta.IP)
	if err != nil {
		return SignInResult{}, "", err
	}
	res, err := a.signInUser(ctx, user, false, meta)
	return res, p.ReturnTo, err
}

// secondFactor checks the code of a pending step of purpose and ends the
// step; it returns the user, who is not disabled.
func (a *Accounts) secondFactor(ctx context.Context, pendingID, code, purpose string, ip *netip.Addr) (*store.User, pending, error) {
	p, userID, err := a.loadPending(ctx, pendingID, purpose)
	if err != nil {
		return nil, pending{}, err
	}
	stored, err := a.store.GetPassword(ctx, userID)
	if store.IsNotFound(err) || (err == nil && !stored.UpdatedAt.Equal(p.PasswordAt)) {
		return nil, pending{}, ErrPendingNotFound
	}
	if err != nil {
		return nil, pending{}, fmt.Errorf("read the password: %w", err)
	}
	key := userKey(userID)
	if waitErr := a.attempt(ctx, backoffCode, key); waitErr != nil {
		return nil, pending{}, waitErr
	}
	ok, err := a.checkCode(ctx, userID, code, ip)
	if err != nil {
		return nil, pending{}, err
	}
	if !ok {
		a.auditFailure(ctx, userID, ip, map[string]any{"method": MethodPassword, "factor": "second"})
		return nil, pending{}, ErrWrongCode
	}
	a.succeed(ctx, backoffCode, key)
	if delErr := a.Redis.Del(ctx, pendingKey(pendingID)).Err(); delErr != nil {
		return nil, pending{}, fmt.Errorf("end the pending sign-in: %w", delErr)
	}
	user, err := a.store.GetUser(ctx, userID)
	if err != nil {
		return nil, pending{}, fmt.Errorf("read the user: %w", err)
	}
	if user.DisabledAt != nil {
		return nil, pending{}, ErrUserDisabled
	}
	return &user, p, nil
}

// checkCode verifies a TOTP code or uses a recovery code.
func (a *Accounts) checkCode(ctx context.Context, userID uuid.UUID, code string, ip *netip.Addr) (bool, error) {
	if totp.LooksLikeRecoveryCode(code) {
		var used bool
		err := a.store.InTx(ctx, func(q *store.Queries) error {
			n, err := q.UseRecoveryCode(ctx, store.UseRecoveryCodeParams{UserID: userID, CodeHash: totp.HashRecoveryCode(code)})
			if err != nil {
				return fmt.Errorf("use a recovery code: %w", err)
			}
			if used = n == 1; !used {
				return nil
			}
			left, err := q.CountUnusedRecoveryCodes(ctx, userID)
			if err != nil {
				return fmt.Errorf("count recovery codes: %w", err)
			}
			return audit.Record(ctx, q, &audit.Entry{ActorID: &userID, IP: ip, Action: audit.ActionRecoveryCodeUse,
				TargetType: audit.TargetUser, TargetID: userID.String(), Metadata: map[string]any{"left": left}})
		})
		return used, err
	}
	tf, err := a.store.GetTwoFactor(ctx, userID)
	if store.IsNotFound(err) {
		// Turned off since the password step: no code can match.
		return false, nil
	}
	if err != nil {
		return false, fmt.Errorf("read two-factor: %w", err)
	}
	if tf.EnabledAt == nil {
		return false, nil
	}
	secret, err := a.secret(&tf)
	if err != nil {
		return false, err
	}
	step, ok := totp.Verify(secret, code, a.Now(), tf.LastUsedStep)
	if !ok {
		return false, nil
	}
	n, err := a.store.UseTwoFactorStep(ctx, store.UseTwoFactorStepParams{UserID: userID, Step: step})
	if err != nil {
		return false, fmt.Errorf("record the code: %w", err)
	}
	return n == 1, nil // 0: the same code was used a moment ago
}

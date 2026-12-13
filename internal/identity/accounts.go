package identity

import (
	"context"
	"errors"
	"fmt"
	"net/mail"
	"net/netip"
	"strings"
	"sync"
	"time"
	"uuid"

	goredis "github.com/redis/go-redis/v9"

	"github.com/the-asmit/nook/internal/apperr"
	"github.com/the-asmit/nook/internal/audit"
	"github.com/the-asmit/nook/internal/auth"
	nookmail "github.com/the-asmit/nook/internal/mail"
	"github.com/the-asmit/nook/internal/password"
	"github.com/the-asmit/nook/internal/ratelimit"
	"github.com/the-asmit/nook/internal/secrets"
	"github.com/the-asmit/nook/internal/store"
)

// Link lifetimes.
const (
	VerifyLinkTTL = 24 * time.Hour
	ResetLinkTTL  = 30 * time.Minute
)

// Token purposes (email_tokens.purpose).
const (
	purposeVerify = "verify"
	purposeReset  = "reset"
)

// Errors of email and password accounts. None of them tells whether an
// address has an account.
var (
	// ErrBadCredentials is every failed password sign-in.
	ErrBadCredentials = errors.New("the email address or password is incorrect")
	// ErrLinkInvalid means a verification or reset link is unknown, used
	// or expired.
	ErrLinkInvalid = errors.New("this link is no longer valid")
	// ErrBadEmail means the address is not one.
	ErrBadEmail = apperr.Invalid("invalid_email", "enter a valid email address")
)

// Mailer queues emails.
type Mailer interface {
	Enqueue(ctx context.Context, m *nookmail.Message) error
}

// AccountDeps are what email and password accounts need besides the
// sign-in service.
type AccountDeps struct {
	Keyring *secrets.Keyring
	Limiter *ratelimit.Limiter
	Mailer  Mailer
	Redis   *goredis.Client
	// Site is the control plane's public URL, the base of emailed links.
	Site string
	// Now is the clock (time.Now outside tests).
	Now func() time.Time
}

// Accounts are email and password accounts: sign-up with verification,
// sign-in with optional two-factor, resets and changes.
type Accounts struct {
	*Service
	AccountDeps
	// background is work started after an answer (later).
	background sync.WaitGroup
}

// NewAccounts returns the email and password accounts.
func NewAccounts(svc *Service, d *AccountDeps) *Accounts {
	a := &Accounts{Service: svc, AccountDeps: *d}
	if a.Now == nil {
		a.Now = time.Now
	}
	return a
}

// normalizeEmail checks and trims an address typed into a form.
func normalizeEmail(raw string) (string, error) {
	e := strings.TrimSpace(raw)
	a, err := mail.ParseAddress(e)
	if err != nil || a.Address != e || len(e) > 254 || !strings.Contains(e[strings.LastIndexByte(e, '@')+1:], ".") {
		return "", ErrBadEmail
	}
	return e, nil
}

// SignUp asks for an account for an address. The answer is the same
// whatever happens next, and comes before the work that depends on the
// address, so neither the answer nor its timing reveals whether the address
// has an account: a new, admitted address gets a link to choose a password;
// one with an account gets a note to sign in instead; one the policy does
// not admit gets an explanation. Only a malformed address, or too many
// emails from this client, is an error.
func (a *Accounts) SignUp(ctx context.Context, rawEmail, name string, meta RequestMeta) error {
	email, err := normalizeEmail(rawEmail)
	if err != nil {
		return err
	}
	allowed, err := a.allowMail(ctx, email, meta.IP)
	if err != nil || !allowed {
		// Too many emails to this address already: nothing more is sent,
		// and the answer stays the same.
		return err
	}
	name = truncateRunes(strings.TrimSpace(name), 200)
	a.later(ctx, "sign-up", func(ctx context.Context) error { return a.signUp(ctx, email, name, meta.IP) })
	return nil
}

// signUp stores the link (or finds why not) and queues the email.
func (a *Accounts) signUp(ctx context.Context, email, name string, ip *netip.Addr) error {
	kind, raw := nookmail.KindVerify, auth.NewSecret()
	txErr := a.store.InTx(ctx, func(q *store.Queries) error {
		existing, err := q.GetUserByEmail(ctx, email)
		switch {
		case err == nil:
			kind = nookmail.KindAccountExists
			return audit.Record(ctx, q, &audit.Entry{IP: ip, Action: audit.ActionSignUpRequest,
				TargetType: audit.TargetUser, TargetID: existing.ID.String(), Metadata: map[string]any{"existing": true}})
		case !store.IsNotFound(err):
			return fmt.Errorf("look up the address: %w", err)
		}
		if _, err := a.admit(ctx, q, email); errors.Is(err, ErrNotInvited) {
			kind = nookmail.KindSignUpRefused
			return nil
		} else if err != nil {
			return err
		}
		if err := q.InvalidateEmailTokens(ctx, store.InvalidateEmailTokensParams{Email: email, Purpose: purposeVerify}); err != nil {
			return fmt.Errorf("retire earlier links: %w", err)
		}
		return q.CreateEmailToken(ctx, store.CreateEmailTokenParams{
			TokenHash: auth.Hash(raw), Purpose: purposeVerify, Email: email, Name: name, TtlSeconds: VerifyLinkTTL.Seconds(),
		})
	})
	if txErr != nil {
		return txErr
	}
	switch kind {
	case nookmail.KindVerify:
		return a.send(ctx, kind, email, "/verify?token="+raw, "Choose a password", "24 hours")
	case nookmail.KindAccountExists:
		return a.send(ctx, kind, email, "/signin", "Sign in", "")
	default:
		return a.send(ctx, kind, email, "/signup", "Sign up again", "")
	}
}

// later runs work that depends on the address after the answer has gone,
// so the answer's timing does not depend on it either. Shutdown waits for
// it (Wait); a failure is logged, and the person can ask again.
func (a *Accounts) later(ctx context.Context, what string, work func(context.Context) error) {
	a.background.Add(1)
	go func() {
		defer a.background.Done()
		bg, cancel := context.WithTimeout(context.WithoutCancel(ctx), laterTimeout)
		defer cancel()
		if err := work(bg); err != nil {
			a.logger.ErrorContext(bg, "finish a "+what+" request", "error", err.Error())
		}
	}()
}

// laterTimeout bounds work started by later.
const laterTimeout = 30 * time.Second

// Wait waits for work started after an answer (sign-ups, reset requests,
// failure audits) to finish; the server calls it before closing its
// connections.
func (a *Accounts) Wait() { a.background.Wait() }

// PendingSignUp is a verification link that still works, for the page
// that asks to confirm.
type PendingSignUp struct {
	Email string
}

// PeekVerification reports whether a verification link still works,
// without using it (a mail scanner opening the link changes nothing).
func (a *Accounts) PeekVerification(ctx context.Context, raw string) (PendingSignUp, error) {
	if !auth.LooksLikeSecret(raw) {
		return PendingSignUp{}, ErrLinkInvalid
	}
	t, err := a.store.PeekEmailToken(ctx, store.PeekEmailTokenParams{TokenHash: auth.Hash(raw), Purpose: purposeVerify})
	if store.IsNotFound(err) {
		return PendingSignUp{}, ErrLinkInvalid
	}
	if err != nil {
		return PendingSignUp{}, fmt.Errorf("read the link: %w", err)
	}
	return PendingSignUp{Email: t.Email}, nil
}

// Verify uses a verification link with the password chosen on its page:
// the account is created now (if the policy still admits the address).
// The person then signs in; holding the link alone gives no session.
func (a *Accounts) Verify(ctx context.Context, raw, pw string, ip *netip.Addr) (store.User, error) {
	pending, err := a.PeekVerification(ctx, raw)
	if err != nil {
		return store.User{}, err
	}
	if weakErr := password.Check(pw, pending.Email); weakErr != nil {
		return store.User{}, apperr.Invalid("weak_password", "%s", weakErr.Error())
	}
	hash, err := password.Hash(pw)
	if err != nil {
		return store.User{}, err
	}
	var user store.User
	txErr := a.store.InTx(ctx, func(q *store.Queries) error {
		t, err := q.UseEmailToken(ctx, store.UseEmailTokenParams{TokenHash: auth.Hash(raw), Purpose: purposeVerify})
		if store.IsNotFound(err) {
			return ErrLinkInvalid
		}
		if err != nil {
			return fmt.Errorf("use the link: %w", err)
		}
		invited, err := a.admit(ctx, q, t.Email)
		if err != nil {
			return err
		}
		user, err = a.createUser(ctx, q, &newAccount{Email: t.Email, Name: t.Name, Method: MethodPassword, Invited: invited}, ip)
		if err != nil {
			return err
		}
		if err := q.SetPassword(ctx, store.SetPasswordParams{UserID: user.ID, Hash: hash}); err != nil {
			return fmt.Errorf("store the password: %w", err)
		}
		if err := q.InvalidateEmailTokens(ctx, store.InvalidateEmailTokensParams{Email: t.Email, Purpose: purposeVerify}); err != nil {
			return fmt.Errorf("retire other links: %w", err)
		}
		return audit.Record(ctx, q, &audit.Entry{ActorID: &user.ID, IP: ip, Action: audit.ActionEmailVerify,
			TargetType: audit.TargetUser, TargetID: user.ID.String()})
	})
	if store.IsUniqueViolation(txErr, "users_email_key") {
		// Another sign-in created the account since the sign-up.
		return store.User{}, ErrEmailInUse
	}
	return user, txErr
}

// send queues an email of kind with a link to path on the site.
func (a *Accounts) send(ctx context.Context, kind, to, path, action, expires string) error {
	m, err := nookmail.Render(kind, to, &nookmail.Data{Site: a.Site, Link: a.Site + path, Action: action, Expires: expires})
	if err != nil {
		return err
	}
	return a.Mailer.Enqueue(ctx, &m)
}

// userKey is the backoff key of an account.
func userKey(id uuid.UUID) string { return "user:" + id.String() }

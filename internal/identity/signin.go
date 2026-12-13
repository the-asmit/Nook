package identity

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"net/netip"
	"slices"
	"strings"
	"unicode/utf8"
	"uuid"

	"github.com/the-asmit/nook/internal/audit"
	"github.com/the-asmit/nook/internal/auth"
	"github.com/the-asmit/nook/internal/store"
	"github.com/the-asmit/nook/internal/workspace"
)

// Sign-in refusals. Each maps to a page explaining what happened.
var (
	// ErrEmailNotVerified means the provider did not vouch for the email.
	ErrEmailNotVerified = errors.New("the identity provider has not verified this email address")
	// ErrNotInvited means the person may not create an account here.
	ErrNotInvited = errors.New("this email address is not allowed to sign in")
	// ErrUserDisabled means the account exists but was disabled.
	ErrUserDisabled = errors.New("this account is disabled")
	// ErrEmailInUse means another account already has this email. Accounts
	// are never linked by email: that would let anyone who controls an
	// address at a second provider take over the account.
	ErrEmailInUse = errors.New("this email address belongs to a different account")
)

// Policy decides who may create an account.
type Policy struct {
	domains   []string
	bootstrap []string
}

// NewPolicy builds the policy from configuration.
func NewPolicy(cfg *Config) Policy {
	lower := func(in []string) []string {
		out := make([]string, len(in))
		for i, s := range in {
			out[i] = strings.ToLower(strings.TrimSpace(s))
		}
		return out
	}
	return Policy{domains: lower(cfg.AllowedEmailDomains), bootstrap: lower(cfg.BootstrapAdminEmails)}
}

// IsBootstrapAdmin reports whether email is a configured bootstrap admin.
func (p Policy) IsBootstrapAdmin(email string) bool {
	return slices.Contains(p.bootstrap, strings.ToLower(email))
}

// DomainAllowed reports whether email's domain is on the allow-list. Only
// exact domain matches count; subdomains must be listed explicitly.
func (p Policy) DomainAllowed(email string) bool {
	at := strings.LastIndexByte(email, '@')
	return at > 0 && slices.Contains(p.domains, strings.ToLower(email[at+1:]))
}

// RequestMeta is information about the browser signing in.
type RequestMeta struct {
	UserAgent string
	IP        *netip.Addr
	// PreviousSession is the raw session cookie the browser already had,
	// if any; it is revoked so each sign-in starts a fresh session.
	PreviousSession string
}

// SignInResult is a successful sign-in.
type SignInResult struct {
	User       store.User
	RawSession string
	Session    store.Session
	NewUser    bool
}

// Service signs people in.
type Service struct {
	store    *store.Store
	sessions *auth.Sessions
	policy   Policy
	logger   *slog.Logger
}

// NewService returns a sign-in service.
func NewService(s *store.Store, sessions *auth.Sessions, policy Policy, logger *slog.Logger) *Service {
	return &Service{store: s, sessions: sessions, policy: policy, logger: logger}
}

// cleanIdentity checks and bounds what a provider reported.
func cleanIdentity(ident *Identity) (Identity, error) {
	id := *ident
	if !slices.Contains(externalMethods, id.Method) || id.Issuer == "" || id.Subject == "" {
		// A connector bug, not something a person can cause.
		return Identity{}, fmt.Errorf("identity without a provider method, issuer or subject (method %q)", id.Method)
	}
	id.Email = strings.TrimSpace(id.Email)
	if !id.EmailVerified || id.Email == "" || len(id.Email) > 254 || !strings.Contains(id.Email, "@") {
		return Identity{}, ErrEmailNotVerified
	}
	id.Name = truncateRunes(id.Name, 200)
	if len(id.Picture) > 2048 || !strings.HasPrefix(id.Picture, "https://") {
		id.Picture = ""
	}
	return id, nil
}

// SignIn admits a verified identity from a provider: it finds or creates
// the account, accepts its open invitations, rotates the session and
// audits it, all in one transaction, so a refused sign-in leaves nothing
// behind.
func (s *Service) SignIn(ctx context.Context, ident *Identity, meta RequestMeta) (SignInResult, error) {
	id, err := cleanIdentity(ident)
	if err != nil {
		return SignInResult{}, err
	}
	var res SignInResult
	txErr := s.store.InTx(ctx, func(q *store.Queries) error {
		user, isNew, err := s.upsertExternal(ctx, q, &id, meta.IP)
		if err != nil {
			return err
		}
		res, err = s.finish(ctx, q, &user, isNew, id.Method, false, meta)
		return err
	})
	if store.IsUniqueViolation(txErr, "users_email_key") {
		return SignInResult{}, ErrEmailInUse
	}
	return res, txErr
}

// finish completes any sign-in: invitations, a fresh session, the audit
// record.
func (s *Service) finish(ctx context.Context, q *store.Queries, user *store.User, isNew bool, method string, twoFactorSetup bool, meta RequestMeta) (SignInResult, error) {
	if err := workspace.AcceptInvitations(ctx, q, user, meta.IP); err != nil {
		return SignInResult{}, err
	}
	if err := s.sessions.RevokeRaw(ctx, q, meta.PreviousSession); err != nil {
		return SignInResult{}, err
	}
	raw, sess, err := s.sessions.Create(ctx, q, &auth.NewSession{
		UserID: user.ID, UserAgent: meta.UserAgent, IP: meta.IP, Method: method, TwoFactorSetup: twoFactorSetup,
	})
	if err != nil {
		return SignInResult{}, err
	}
	err = audit.Record(ctx, q, &audit.Entry{
		ActorID: audit.Ptr(user.ID), IP: meta.IP,
		Action: audit.ActionSignIn, TargetType: audit.TargetSession, TargetID: sess.ID.String(),
		Metadata: map[string]any{"new_user": isNew, "method": method},
	})
	if err != nil {
		return SignInResult{}, err
	}
	return SignInResult{User: *user, RawSession: raw, Session: sess, NewUser: isNew}, nil
}

// upsertExternal returns the account an identity belongs to (refreshing
// it) or creates one if the policy admits the email.
func (s *Service) upsertExternal(ctx context.Context, q *store.Queries, id *Identity, ip *netip.Addr) (store.User, bool, error) {
	existing, err := q.GetUserByIdentity(ctx, store.GetUserByIdentityParams{Issuer: id.Issuer, Subject: id.Subject})
	switch {
	case err == nil:
		user, refreshErr := s.refreshUser(ctx, q, &existing, id, ip)
		return user, false, refreshErr
	case !store.IsNotFound(err):
		return store.User{}, false, fmt.Errorf("look up user: %w", err)
	}
	invited, err := s.admit(ctx, q, id.Email)
	if err != nil {
		return store.User{}, false, err
	}
	user, err := s.createUser(ctx, q, &newAccount{Email: id.Email, Name: id.Name, Picture: id.Picture, Method: id.Method, Invited: invited}, ip)
	if err != nil {
		return store.User{}, false, err
	}
	if _, err := q.CreateIdentity(ctx, store.CreateIdentityParams{
		UserID: user.ID, Method: id.Method, Issuer: id.Issuer, Subject: id.Subject, Email: id.Email,
	}); err != nil {
		return store.User{}, false, fmt.Errorf("record the identity: %w", err)
	}
	return user, true, nil
}

// admit decides whether email may create an account and reports whether
// an invitation is the reason; a refusal logs only the domain.
func (s *Service) admit(ctx context.Context, q *store.Queries, email string) (bool, error) {
	invited, err := q.HasOpenInvitation(ctx, email)
	if err != nil {
		return false, fmt.Errorf("check invitations: %w", err)
	}
	if invited || s.policy.IsBootstrapAdmin(email) || s.policy.DomainAllowed(email) {
		return invited, nil
	}
	settings, err := q.GetInstanceSettings(ctx)
	if err != nil {
		return false, fmt.Errorf("read the sign-up setting: %w", err)
	}
	if settings.OpenSignup {
		return false, nil
	}
	// The full address is personal data of someone who has no account here.
	s.logger.WarnContext(ctx, "sign-in refused: not invited", "email_domain", emailDomain(email))
	return false, ErrNotInvited
}

// newAccount is an account about to be created.
type newAccount struct {
	Email, Name, Picture, Method string
	Invited                      bool
}

// createUser creates an admitted account with its personal workspace,
// granting instance admin to bootstrap admins, audited.
func (s *Service) createUser(ctx context.Context, q *store.Queries, a *newAccount, ip *netip.Addr) (store.User, error) {
	bootstrap := s.policy.IsBootstrapAdmin(a.Email)
	user, err := q.CreateUser(ctx, store.CreateUserParams{
		Email: a.Email, Name: a.Name, AvatarUrl: a.Picture, IsInstanceAdmin: bootstrap,
	})
	if err != nil {
		return store.User{}, fmt.Errorf("create user: %w", err)
	}
	err = audit.Record(ctx, q, &audit.Entry{
		ActorID: audit.Ptr(user.ID), IP: ip,
		Action: audit.ActionUserCreate, TargetType: audit.TargetUser, TargetID: user.ID.String(),
		Metadata: map[string]any{"email": user.Email, "method": a.Method, "invited": a.Invited},
	})
	if err != nil {
		return store.User{}, err
	}
	if bootstrap {
		if err := recordAdminGrant(ctx, q, &user, ip); err != nil {
			return store.User{}, err
		}
	}
	if _, err := workspace.CreatePersonal(ctx, q, &user, ip); err != nil {
		return store.User{}, err
	}
	return user, nil
}

// refreshUser records a returning user's sign-in with an identity.
//
// The allow-list gates account creation only. People admitted by
// invitation keep access after their invitation is used up; access is
// withdrawn by disabling the account. The account's email and profile
// follow the provider only while this identity is its one sign-in method:
// with several, the account's address must not change behind the user's
// back (it is also their password sign-in).
func (s *Service) refreshUser(ctx context.Context, q *store.Queries, existing *store.User, id *Identity, ip *netip.Addr) (store.User, error) {
	if existing.DisabledAt != nil {
		return store.User{}, ErrUserDisabled
	}
	methods, err := countMethods(ctx, q, existing.ID)
	if err != nil {
		return store.User{}, err
	}
	params := store.RecordUserSignInParams{
		ID: existing.ID, Email: existing.Email, Name: existing.Name, AvatarUrl: existing.AvatarUrl,
		GrantInstanceAdmin: s.policy.IsBootstrapAdmin(existing.Email),
	}
	if methods == 1 {
		params.Email, params.Name, params.AvatarUrl = id.Email, id.Name, id.Picture
		params.GrantInstanceAdmin = s.policy.IsBootstrapAdmin(id.Email)
	}
	user, err := q.RecordUserSignIn(ctx, params)
	if err != nil {
		return store.User{}, fmt.Errorf("update user: %w", err)
	}
	if err := q.TouchIdentity(ctx, store.TouchIdentityParams{Issuer: id.Issuer, Subject: id.Subject, Email: id.Email}); err != nil {
		return store.User{}, fmt.Errorf("record the identity's use: %w", err)
	}
	if user.IsInstanceAdmin && !existing.IsInstanceAdmin {
		if err := recordAdminGrant(ctx, q, &user, ip); err != nil {
			return store.User{}, err
		}
	}
	return user, nil
}

// countMethods counts a user's sign-in methods: identities and a password.
func countMethods(ctx context.Context, q *store.Queries, userID uuid.UUID) (int, error) {
	ids, err := q.ListUserIdentities(ctx, userID)
	if err != nil {
		return 0, fmt.Errorf("list sign-in methods: %w", err)
	}
	n := len(ids)
	if _, err := q.GetPassword(ctx, userID); err == nil {
		n++
	} else if !store.IsNotFound(err) {
		return 0, fmt.Errorf("read the password: %w", err)
	}
	return n, nil
}

func recordAdminGrant(ctx context.Context, q *store.Queries, user *store.User, ip *netip.Addr) error {
	return audit.Record(ctx, q, &audit.Entry{
		ActorID: audit.Ptr(user.ID), IP: ip,
		Action: audit.ActionInstanceAdminGrant, TargetType: audit.TargetUser, TargetID: user.ID.String(),
		Metadata: map[string]any{"reason": "bootstrap_admin"},
	})
}

func emailDomain(email string) string {
	if at := strings.LastIndexByte(email, '@'); at >= 0 {
		return strings.ToLower(email[at+1:])
	}
	return ""
}

func truncateRunes(s string, n int) string {
	if utf8.RuneCountInString(s) <= n {
		return s
	}
	return string([]rune(s)[:n])
}

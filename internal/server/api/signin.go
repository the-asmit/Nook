package api

import (
	"net/http"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/the-asmit/nook/internal/apperr"
	"github.com/the-asmit/nook/internal/auth"
	"github.com/the-asmit/nook/internal/identity"
)

// Errors of the sign-in method endpoints.
var (
	errRecentSignIn = apperr.ForbiddenCode("recent_sign_in_required", "sign in again first: this change needs a sign-in from the last 10 minutes")
	errNoPasswords  = apperr.Conflict("password_disabled", "this installation does not use passwords")
	errSetupOnly    = apperr.ForbiddenCode("two_factor_setup_required", "set up two-factor first: this installation requires it for password accounts")
)

// setupRoutes are what a session limited to setting up two-factor may use.
var setupRoutes = map[string]bool{
	"GET /api/v1/me": true, "GET /api/v1/server": true, "GET /api/v1/me/sign-in": true,
	"POST /api/v1/me/two-factor/setup": true, "POST /api/v1/me/two-factor/enable": true, "POST /api/v1/auth/logout": true,
}

// limitTwoFactorSetup keeps a limited session to setting up two-factor.
func (h *V1) limitTwoFactorSetup(c *gin.Context) {
	if p := principal(c); p.TwoFactorSetup && !setupRoutes[c.Request.Method+" "+c.FullPath()] {
		writeError(c, h.Logger, errSetupOnly)
		return
	}
	c.Next()
}

// requireRecentSignIn guards changes to how one signs in.
func (h *V1) requireRecentSignIn(c *gin.Context) bool {
	if !principal(c).SignedInRecently(time.Now()) {
		writeError(c, h.Logger, errRecentSignIn)
		return false
	}
	return true
}

// SignInMethodView is one way the user can sign in.
type SignInMethodView struct {
	// ID identifies a linked provider account ("" for the password).
	ID       string     `json:"id"`
	Method   string     `json:"method"`
	Email    string     `json:"email"`
	LinkedAt time.Time  `json:"linked_at"`
	LastUsed *time.Time `json:"last_used_at"`
}

// ProviderView is a provider the installation offers.
type ProviderView struct {
	Method string `json:"method"`
	Label  string `json:"label"`
}

// SignInView is everything the account page shows about signing in.
type SignInView struct {
	Methods []SignInMethodView `json:"methods"`
	// Providers are the providers the installation offers (to link).
	Providers []ProviderView `json:"providers"`
	// PasswordsEnabled says whether the installation uses passwords.
	PasswordsEnabled bool `json:"passwords_enabled"`
	TwoFactor        struct {
		Enabled       bool  `json:"enabled"`
		RecoveryCodes int64 `json:"recovery_codes"`
		// Required by the installation for password accounts.
		Required bool `json:"required"`
	} `json:"two_factor"`
	// RecentSignIn says whether changes that need a recent sign-in can be
	// made now; RecentUntil is until when.
	RecentSignIn bool      `json:"recent_sign_in"`
	RecentUntil  time.Time `json:"recent_until"`
}

func (h *V1) signInInfo(c *gin.Context) {
	ctx := c.Request.Context()
	p := principal(c)
	methods, err := h.SignIn.Methods(ctx, p.User.ID)
	if err != nil {
		writeError(c, h.Logger, err)
		return
	}
	out := SignInView{Methods: []SignInMethodView{}, Providers: []ProviderView{}, PasswordsEnabled: h.Accounts != nil,
		RecentSignIn: p.SignedInRecently(time.Now()), RecentUntil: p.SignedInAt.Add(auth.RecentSignIn)}
	for _, m := range methods {
		out.Methods = append(out.Methods, SignInMethodView{ID: m.ID, Method: m.Method, Email: m.Email, LinkedAt: m.LinkedAt, LastUsed: m.LastUsed})
	}
	for _, conn := range h.Connectors.All() {
		out.Providers = append(out.Providers, ProviderView{Method: conn.Method(), Label: conn.Label()})
	}
	settings, err := h.Admin.Settings(ctx)
	if err != nil {
		writeError(c, h.Logger, err)
		return
	}
	out.TwoFactor.Required = settings.RequireTwoFactor
	if h.Accounts != nil {
		st, err := h.Accounts.TwoFactor(ctx, p.User.ID)
		if err != nil {
			writeError(c, h.Logger, err)
			return
		}
		out.TwoFactor.Enabled, out.TwoFactor.RecoveryCodes = st.Enabled, st.RecoveryCodes
	}
	c.JSON(http.StatusOK, out)
}

// LinkStartView is where the browser goes to link a provider account.
type LinkStartView struct {
	RedirectURL string `json:"redirect_url"`
}

// startLink starts a provider flow that adds the identity to the caller's
// account; the provider sends the browser back to the control plane's
// callback, which finishes it. It is an API call (CSRF header, recent
// sign-in) rather than a form, because the dashboard's CSP allows forms
// to post only to this origin, redirects included.
func (h *V1) startLink(c *gin.Context) {
	if !h.requireRecentSignIn(c) {
		return
	}
	ctx := c.Request.Context()
	p := principal(c)
	method := c.Param("method")
	conn, ok := h.Connectors.Get(method)
	if !ok {
		writeError(c, h.Logger, apperr.NotFound("this installation does not offer that way to sign in"))
		return
	}
	id, flow, err := h.Flows.Begin(ctx, identity.FlowStart{Method: method, Mode: identity.FlowLink, UserID: p.User.ID.String(), ReturnTo: "/account"})
	if err != nil {
		writeError(c, h.Logger, err)
		return
	}
	target, err := conn.AuthCodeURL(ctx, flow.State, flow.Nonce, flow.Verifier)
	if err != nil {
		h.Logger.WarnContext(ctx, "identity provider unavailable", "method", method, "error", err.Error())
		writeError(c, h.Logger, apperr.Unavailable("provider_unavailable", "%s cannot be reached right now; try again in a moment", conn.Label()))
		return
	}
	h.Auth.Site().SetCookie(c.Writer, identity.FlowCookie, id, time.Now().Add(identity.FlowTTL))
	c.Header("Cache-Control", "no-store")
	c.JSON(http.StatusOK, LinkStartView{RedirectURL: target})
}

func (h *V1) unlinkMethod(c *gin.Context) {
	if !h.requireRecentSignIn(c) {
		return
	}
	id, err := pathUUID(c, "method_id")
	if err != nil {
		writeError(c, h.Logger, err)
		return
	}
	if err := h.SignIn.Unlink(c.Request.Context(), principal(c).User.ID, id, principal(c).CredentialID, clientIP(c)); err != nil {
		writeError(c, h.Logger, err)
		return
	}
	c.Status(http.StatusNoContent)
}

// accounts returns the password accounts, or answers that passwords are off.
func (h *V1) accounts(c *gin.Context) *identity.Accounts {
	if h.Accounts == nil {
		writeError(c, h.Logger, errNoPasswords)
	}
	return h.Accounts
}

// AddPasswordRequest adds a password to an account.
type AddPasswordRequest struct {
	Password string `json:"password"`
}

func (h *V1) addPassword(c *gin.Context) {
	a := h.accounts(c)
	var req AddPasswordRequest
	if a == nil || !h.requireRecentSignIn(c) || !decodeJSON(c, &req) {
		return
	}
	if err := a.AddPassword(c.Request.Context(), principal(c), req.Password, clientIP(c)); err != nil {
		writeError(c, h.Logger, err)
		return
	}
	c.Status(http.StatusNoContent)
}

// ChangePasswordRequest changes a password; the current one is required.
type ChangePasswordRequest struct {
	Current string `json:"current"`
	New     string `json:"new"`
}

func (h *V1) changePassword(c *gin.Context) {
	a := h.accounts(c)
	var req ChangePasswordRequest
	if a == nil || !decodeJSON(c, &req) {
		return
	}
	if err := a.ChangePassword(c.Request.Context(), principal(c), req.Current, req.New, clientIP(c)); err != nil {
		writeError(c, h.Logger, err)
		return
	}
	c.Status(http.StatusNoContent)
}

func (h *V1) removePassword(c *gin.Context) {
	a := h.accounts(c)
	if a == nil || !h.requireRecentSignIn(c) {
		return
	}
	if err := a.RemovePassword(c.Request.Context(), principal(c), clientIP(c)); err != nil {
		writeError(c, h.Logger, err)
		return
	}
	c.Status(http.StatusNoContent)
}

// SettingsView are the installation's sign-in settings.
type SettingsView struct {
	OpenSignup       bool `json:"open_signup"`
	RequireTwoFactor bool `json:"require_two_factor"`
}

// SignInSettingsView are the settings with the sign-in methods the
// installation offers (NOOK_AUTH_METHODS: read-only here).
type SignInSettingsView struct {
	SettingsView
	Methods []ProviderView `json:"methods"`
}

func (h *V1) settingsView(s identity.Settings) SignInSettingsView {
	out := SignInSettingsView{SettingsView: SettingsView{OpenSignup: s.OpenSignup, RequireTwoFactor: s.RequireTwoFactor}, Methods: []ProviderView{}}
	if h.Accounts != nil {
		out.Methods = append(out.Methods, ProviderView{Method: identity.MethodPassword, Label: "Email and password"})
	}
	for _, conn := range h.Connectors.All() {
		out.Methods = append(out.Methods, ProviderView{Method: conn.Method(), Label: conn.Label()})
	}
	return out
}

func (h *V1) getSettings(c *gin.Context) {
	s, err := h.Admin.Settings(c.Request.Context())
	if err != nil {
		writeError(c, h.Logger, err)
		return
	}
	c.JSON(http.StatusOK, h.settingsView(s))
}

func (h *V1) updateSettings(c *gin.Context) {
	var req SettingsView
	if !decodeJSON(c, &req) {
		return
	}
	s, err := h.Admin.UpdateSettings(c.Request.Context(), actor(c), identity.Settings{OpenSignup: req.OpenSignup, RequireTwoFactor: req.RequireTwoFactor})
	if err != nil {
		writeError(c, h.Logger, err)
		return
	}
	c.JSON(http.StatusOK, h.settingsView(s))
}

package web

import (
	"crypto/subtle"
	"errors"
	"net/http"
	"net/netip"
	"net/url"
	"strings"
	"time"
	"uuid"

	"github.com/gin-gonic/gin"

	"github.com/the-asmit/nook/internal/auth"
	"github.com/the-asmit/nook/internal/identity"
	"github.com/the-asmit/nook/internal/store"
)

func urlQueryEscape(s string) string {
	return url.QueryEscape(s)
}

// clientIP is the caller's address: the visitor's as the gateway reported
// it on the auth host, the connection's (or trusted proxies') otherwise.
func clientIP(c *gin.Context) *netip.Addr {
	if v, ok := c.Get(forwardedIPKey); ok {
		if addr, ok := v.(netip.Addr); ok {
			return &addr
		}
	}
	addr, err := netip.ParseAddr(c.ClientIP())
	if err != nil {
		return nil
	}
	addr = addr.Unmap()
	return &addr
}

// providerButton is a "Continue with ..." button on a sign-in page.
type providerButton struct {
	Method, Label, URL string
}

type signinPage struct {
	pageData
	ReturnTo  string
	Providers []providerButton
	// Password shows the email and password form (and the sign-up and
	// reset links).
	Password bool
	Email    string
	// Notice explains why the page is shown (sign in again, verified).
	Notice string
	// Error is a failed password sign-in's message.
	Error string
	// EmailError and PasswordError say what is missing in a field, next
	// to it.
	EmailError, PasswordError string
}

// providers lists the enabled providers' buttons, coming back to returnTo.
func (h *Handlers) providers(returnTo string) []providerButton {
	var out []providerButton
	for _, c := range h.Connectors.All() {
		out = append(out, providerButton{Method: c.Method(), Label: c.Label(),
			URL: "/auth/login/" + c.Method() + "?" + url.Values{"return_to": {returnTo}}.Encode()})
	}
	return out
}

// signinNotices are the messages a link to /signin can ask for.
var signinNotices = map[string]string{
	"reauth":   "Sign in again to confirm it is you. Connecting a device and some account changes need a sign-in from the last 10 minutes.",
	"verified": "Your email address is verified. Sign in to continue.",
	"reset":    "Your password was changed and you were signed out everywhere. Sign in with the new password.",
}

func (h *Handlers) signinPage(c *gin.Context) {
	ret := auth.SafeReturnPath(c.Query("return_to"))
	notice := c.Query("notice")
	// Signing in again on purpose (a change that needs a recent sign-in)
	// shows the form even with a session.
	if notice != "reauth" && h.alreadySignedIn(c, ret) {
		return
	}
	h.render(c, http.StatusOK, "signin", signinPage{
		pageData: pageData{Title: "Sign in"}, ReturnTo: ret, Providers: h.providers(ret),
		Password: h.PasswordEnabled, Notice: signinNotices[notice], Email: h.rememberedEmail(c),
	})
}

// alreadySignedIn sends a browser that has a session on (to ret, or to
// setting up two-factor) and reports whether it did.
func (h *Handlers) alreadySignedIn(c *gin.Context, ret string) bool {
	p, err := h.currentUser(c)
	if err != nil {
		// The form still works; signing in replaces whatever is there.
		h.Logger.ErrorContext(c.Request.Context(), "check for a session", "error", err.Error())
		return false
	}
	if p == nil {
		return false
	}
	if p.TwoFactorSetup {
		c.Redirect(http.StatusSeeOther, "/account/two-factor")
		return true
	}
	c.Redirect(http.StatusSeeOther, h.landing(c, p.User.ID, ret))
	return true
}

// login starts a provider's authorization-code flow for signing in. The
// method-less path is the original OIDC one, kept for existing links.
func (h *Handlers) login(c *gin.Context) {
	method := c.Param("method")
	if method == "" {
		method = identity.MethodOIDC
	}
	h.startFlow(c, method, identity.FlowStart{Method: method, Mode: identity.FlowSignIn, ReturnTo: c.Query("return_to")})
}

// startFlow stores a new flow (state, nonce, PKCE verifier) server-side,
// binds it to this browser with a short-lived cookie and redirects to the
// provider.
func (h *Handlers) startFlow(c *gin.Context, method string, start identity.FlowStart) {
	ctx := c.Request.Context()
	conn, ok := h.Connectors.Get(method)
	if !ok {
		h.message(c, http.StatusNotFound, "Sign-in method not available", "This installation does not offer that way to sign in.", true)
		return
	}
	id, flow, err := h.Flows.Begin(ctx, start)
	if err != nil {
		h.Logger.ErrorContext(ctx, "begin sign-in", "error", err.Error())
		h.message(c, http.StatusInternalServerError, "Sign-in is unavailable", "Please try again in a moment.", false)
		return
	}
	target, err := conn.AuthCodeURL(ctx, flow.State, flow.Nonce, flow.Verifier)
	if err != nil {
		h.Logger.WarnContext(ctx, "identity provider unavailable", "method", method, "error", err.Error())
		h.message(c, http.StatusServiceUnavailable, "Sign-in is unavailable",
			conn.Label()+" cannot be reached right now. Please try again in a moment.", false)
		return
	}
	h.Auth.Site().SetCookie(c.Writer, identity.FlowCookie, id, time.Now().Add(identity.FlowTTL))
	c.Redirect(http.StatusFound, target)
}

// callback completes a provider flow when the provider redirects back.
func (h *Handlers) callback(c *gin.Context) {
	ctx := c.Request.Context()
	method := c.Param("method")
	if method == "" {
		method = identity.MethodOIDC
	}
	flow, ident, ok := h.finishFlow(c, method)
	if !ok {
		return
	}
	if flow.Mode == identity.FlowLink {
		h.finishLink(c, &flow, &ident)
		return
	}
	site := h.Auth.Site()
	previous, _ := site.Cookie(c.Request, auth.SessionCookie)
	res, err := h.SignIn.SignIn(ctx, &ident, identity.RequestMeta{
		UserAgent: c.Request.UserAgent(), IP: clientIP(c), PreviousSession: previous,
	})
	if err != nil {
		h.signInRefused(c, err)
		return
	}
	site.SetCookie(c.Writer, auth.SessionCookie, res.RawSession, res.Session.AbsoluteExpiresAt)
	c.Redirect(http.StatusSeeOther, h.landing(c, res.User.ID, flow.ReturnTo))
}

// landing is where a fresh sign-in goes: returnTo, unless it is a
// workspace page the user cannot open. Such a link is usually left in the
// browser by someone else who was signed in before (their page sent the
// browser to sign in again); the user then starts at their own workspace.
func (h *Handlers) landing(c *gin.Context, userID uuid.UUID, returnTo string) string {
	ret := auth.SafeReturnPath(returnTo)
	rest, isWorkspace := strings.CutPrefix(ret, "/w/")
	if !isWorkspace {
		return ret
	}
	slug, _, _ := strings.Cut(rest, "/")
	slug, _, _ = strings.Cut(slug, "?")
	slug, _, _ = strings.Cut(slug, "#")
	_, err := h.Store.GetWorkspaceForMember(c.Request.Context(), store.GetWorkspaceForMemberParams{Slug: slug, UserID: userID})
	if err != nil {
		if !store.IsNotFound(err) {
			h.Logger.ErrorContext(c.Request.Context(), "check the page to return to", "error", err.Error())
		}
		return "/"
	}
	return ret
}

// finishFlow checks the callback against the stored flow and redeems the
// code; on failure it has rendered the page and reports false.
func (h *Handlers) finishFlow(c *gin.Context, method string) (identity.Flow, identity.Identity, bool) {
	ctx := c.Request.Context()
	site := h.Auth.Site()
	flowID, _ := site.Cookie(c.Request, identity.FlowCookie)
	site.ClearCookie(c.Writer, identity.FlowCookie)
	conn, known := h.Connectors.Get(method)
	if errCode := c.Query("error"); errCode != "" {
		h.Logger.InfoContext(ctx, "identity provider returned an error", "method", method, "oidc_error", truncate(errCode, 64))
		h.message(c, http.StatusBadRequest, "Sign-in was canceled", "The provider did not complete the sign-in. You can try again.", true)
		return identity.Flow{}, identity.Identity{}, false
	}
	// Take consumes the flow, so a callback URL can be used at most once.
	flow, err := h.Flows.Take(ctx, flowID)
	if err != nil || !known || flow.Method != method {
		if err != nil && !errors.Is(err, identity.ErrFlowNotFound) {
			h.Logger.ErrorContext(ctx, "load sign-in flow", "error", err.Error())
		}
		h.message(c, http.StatusBadRequest, "Sign-in expired",
			"This sign-in attempt has expired or was started in another browser. Please start again.", true)
		return identity.Flow{}, identity.Identity{}, false
	}
	// The state must match the value generated for *this* browser's flow;
	// otherwise someone is injecting their own authorization code (login
	// CSRF).
	if subtle.ConstantTimeCompare([]byte(c.Query("state")), []byte(flow.State)) != 1 {
		h.Logger.WarnContext(ctx, "sign-in rejected: state mismatch", "method", method)
		h.message(c, http.StatusBadRequest, "Sign-in failed", "The sign-in response did not match the request. Please start again.", true)
		return identity.Flow{}, identity.Identity{}, false
	}
	code := c.Query("code")
	if code == "" || len(code) > 2048 {
		h.message(c, http.StatusBadRequest, "Sign-in failed", "The sign-in response was incomplete. Please start again.", true)
		return identity.Flow{}, identity.Identity{}, false
	}
	ident, err := conn.Exchange(ctx, code, flow.Verifier, flow.Nonce)
	if err != nil && identity.Unreachable(err) {
		h.Logger.WarnContext(ctx, "identity provider unavailable", "method", method, "error", err.Error())
		h.message(c, http.StatusServiceUnavailable, "Sign-in is unavailable",
			conn.Label()+" cannot be reached right now. Please try again in a moment.", true)
		return identity.Flow{}, identity.Identity{}, false
	}
	if err != nil {
		h.Logger.WarnContext(ctx, "sign-in rejected: code exchange or verification failed", "method", method, "error", err.Error())
		h.message(c, http.StatusBadRequest, "Sign-in failed", "Nook could not verify the provider's response. Please start again.", true)
		return identity.Flow{}, identity.Identity{}, false
	}
	return flow, ident, true
}

// finishLink adds the identity to the account the flow was started for,
// which must still be the browser's signed-in account.
func (h *Handlers) finishLink(c *gin.Context, flow *identity.Flow, ident *identity.Identity) {
	p := h.requireUser(c)
	if p == nil {
		return
	}
	if p.User.ID.String() != flow.UserID {
		h.message(c, http.StatusBadRequest, "Linking failed", "You signed in as someone else in the meantime. Start again from your account page.", false)
		return
	}
	userID, err := uuid.Parse(flow.UserID)
	if err == nil {
		err = h.SignIn.Link(c.Request.Context(), userID, ident, clientIP(c))
	}
	switch {
	case err == nil:
		c.Redirect(http.StatusSeeOther, flow.ReturnTo+"?linked="+url.QueryEscape(ident.Method))
	case errors.Is(err, identity.ErrIdentityInUse):
		h.message(c, http.StatusConflict, "Already used by another account",
			"That "+methodLabel(ident.Method)+" account already signs in to a different Nook account, so it cannot be added to yours.", false)
	case errors.Is(err, identity.ErrEmailNotVerified):
		h.message(c, http.StatusForbidden, "Email address not verified",
			methodLabel(ident.Method)+" has not verified the email address of that account. Verify it there, then try again.", false)
	default:
		h.Logger.ErrorContext(c.Request.Context(), "link sign-in method", "error", err.Error())
		h.message(c, http.StatusInternalServerError, "Linking failed", "Something went wrong. Please try again in a moment.", false)
	}
}

// methodLabel names a provider method in messages.
func methodLabel(method string) string {
	switch method {
	case identity.MethodGoogle:
		return "Google"
	case identity.MethodGitHub:
		return "GitHub"
	default:
		return "single sign-on"
	}
}

func (h *Handlers) signInRefused(c *gin.Context, err error) {
	switch {
	case errors.Is(err, identity.ErrNotInvited):
		h.message(c, http.StatusForbidden, "You have not been invited",
			"Your account is not allowed to use this Nook installation. Ask a workspace administrator to invite your email address, then sign in again.", false)
	case errors.Is(err, identity.ErrEmailNotVerified):
		h.message(c, http.StatusForbidden, "Email address not verified",
			"Your provider has not verified your email address. Verify it there, then sign in again.", false)
	case errors.Is(err, identity.ErrUserDisabled):
		h.message(c, http.StatusForbidden, "Account disabled", "Your Nook account has been disabled. Contact an administrator.", false)
	case errors.Is(err, identity.ErrEmailInUse):
		h.message(c, http.StatusConflict, "Account conflict",
			"Another Nook account already uses this email address. Sign in to it with its usual method, then add this one on your account page.", false)
	default:
		h.Logger.ErrorContext(c.Request.Context(), "sign-in failed", "error", err.Error())
		h.message(c, http.StatusInternalServerError, "Sign-in failed", "Something went wrong. Please try again in a moment.", false)
	}
}

func (h *Handlers) logout(c *gin.Context) {
	p, err := h.currentUser(c)
	if err != nil {
		h.Logger.ErrorContext(c.Request.Context(), "authenticate browser", "error", err.Error())
		h.message(c, http.StatusInternalServerError, "Something went wrong", "Please try again in a moment.", false)
		return
	}
	if p == nil {
		c.Redirect(http.StatusSeeOther, "/signed-out")
		return
	}
	if !h.csrfOK(c, p) {
		return
	}
	if err := auth.Logout(c.Request.Context(), h.Store, p, clientIP(c)); err != nil {
		h.Logger.ErrorContext(c.Request.Context(), "sign out", "error", err.Error())
		h.message(c, http.StatusInternalServerError, "Sign-out failed", "Please try again in a moment.", false)
		return
	}
	h.Auth.Site().ClearCookie(c.Writer, auth.SessionCookie)
	c.Redirect(http.StatusSeeOther, "/signed-out")
}

func (h *Handlers) signedOut(c *gin.Context) {
	h.message(c, http.StatusOK, "Signed out", "You have been signed out of Nook.", true)
}

// csrfOK checks a form submission and renders the failure page itself.
func (h *Handlers) csrfOK(c *gin.Context, p *auth.Principal) bool {
	if err := h.Auth.CheckCSRF(c.Request, p, c.PostForm(auth.FormCSRFToken)); err != nil {
		h.Logger.WarnContext(c.Request.Context(), "form rejected: CSRF check failed", "error", err.Error())
		h.message(c, http.StatusForbidden, "Request blocked",
			"This form submission could not be verified. Go back, reload the page and try again.", false)
		return false
	}
	return true
}

func truncate(s string, n int) string {
	if len(s) > n {
		return s[:n]
	}
	return s
}

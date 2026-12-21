package web

import (
	"crypto/subtle"
	"errors"
	"net/http"
	"net/netip"
	"net/url"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/the-asmit/nook/internal/auth"
	"github.com/the-asmit/nook/internal/identity"
	"github.com/the-asmit/nook/internal/platform/config"
	"github.com/the-asmit/nook/internal/routes"
	"github.com/the-asmit/nook/internal/server/ui"
	"github.com/the-asmit/nook/internal/store"
	"github.com/the-asmit/nook/internal/visitor"
)

// The auth host (auth.<apps domain>) is served by the control plane behind
// the gateway: the gateway forwards its requests to /_visitor/... with the
// gateway secret in GatewayHeader. Requests without it are not found, so
// nobody can reach these pages around the gateway.

// VisitorPrefix is where the gateway forwards auth host requests.
const VisitorPrefix = "/_visitor"

// GatewayHeader carries the gateway secret on forwarded requests.
const GatewayHeader = "X-Nook-Gateway-Secret"

// ClientIPHeader carries the visitor's address on forwarded requests. The
// control plane sees only the gateway's address, and the gateway strips
// any X-Nook-* header a client sends, so the value is the gateway's own.
const ClientIPHeader = "X-Nook-Client-IP"

// forwardedIPKey holds the visitor's address from ClientIPHeader in the
// request context, set only once the gateway secret checked out.
const forwardedIPKey = "nook.forwarded_ip"

// visitorSessionCookie is the auth host's own session.
const visitorSessionCookie = "nook_visitor_auth"

// VisitorDeps are the auth host's collaborators.
type VisitorDeps struct {
	Visitors *visitor.Service
	// Connectors are the enabled providers with the auth host's callbacks.
	Connectors *identity.Connectors
	Flows      *identity.Flows
	// Accounts sign Nook accounts in with a password (nil: method off).
	Accounts *identity.Accounts
	// GatewaySecret authenticates forwarded requests.
	GatewaySecret config.Secret
	// Assets serves the dashboard's static files (the pages' stylesheet
	// and fonts) on the auth host; nil without the dashboard.
	Assets gin.HandlerFunc
}

// visitorPendingCookie binds an auth-host second-factor step.
const visitorPendingCookie = "nook_visitor_2fa"

// RegisterVisitor mounts the auth host's pages.
func (h *Handlers) RegisterVisitor(r gin.IRouter, d *VisitorDeps) {
	v := &visitorPages{Handlers: h, VisitorDeps: *d}
	base := d.Visitors.Base()
	v.site = auth.Site{Origin: base.Origin(base.AuthHost()), Secure: base.Scheme == "https"}
	g := r.Group(VisitorPrefix, v.requireGateway)
	g.GET("/", v.home)
	g.GET("/start", v.start)
	g.GET("/login/:method", v.login)
	g.GET("/callback", v.callback)
	g.GET("/callback/:method", v.callback)
	g.GET("/sign-out", v.signOut)
	if d.Accounts != nil {
		g.POST("/signin", v.passwordSignIn)
		g.GET("/two-factor", v.twoFactorPage)
		g.POST("/two-factor", v.twoFactorSubmit)
	}
	if d.Assets != nil {
		g.GET(ui.StaticPrefix+"*file", d.Assets)
	}
}

type visitorPages struct {
	*Handlers
	VisitorDeps
	site auth.Site
}

type visitorPage struct {
	pageData
	Heading, Message, Email, Retry string
	SignOut                        bool
}

// requireGateway answers 404 unless the gateway forwarded the request.
func (v *visitorPages) requireGateway(c *gin.Context) {
	got := c.GetHeader(GatewayHeader)
	if subtle.ConstantTimeCompare([]byte(got), []byte(v.GatewaySecret.Reveal())) != 1 {
		c.AbortWithStatus(http.StatusNotFound)
		return
	}
	if addr, err := netip.ParseAddr(c.GetHeader(ClientIPHeader)); err == nil {
		c.Set(forwardedIPKey, addr.Unmap())
	}
	c.Next()
}

func (v *visitorPages) page(c *gin.Context, status int, p *visitorPage) {
	p.Title = p.Heading
	c.Header("Cache-Control", "no-store")
	v.render(c, status, "visitor", p)
}

func (v *visitorPages) home(c *gin.Context) {
	p := &visitorPage{Heading: "Nook sign-in", Message: "This is where people sign in to the apps of this Nook installation."}
	if sess, err := v.authSession(c); err == nil {
		p.Email, p.SignOut = sess.Email, true
	}
	v.page(c, http.StatusOK, p)
}

func (v *visitorPages) authSession(c *gin.Context) (*sessionView, error) {
	token, ok := v.site.Cookie(c.Request, visitorSessionCookie)
	if !ok {
		return nil, visitor.ErrInvalid
	}
	s, err := v.Visitors.AuthSession(c.Request.Context(), token)
	if err != nil {
		return nil, err
	}
	return &sessionView{row: s, Email: s.Email}, nil
}

// start sends a visitor of an app host on: to the identity provider when
// not signed in here, back to the app with a code when allowed, or to a
// "no access" page.
func (v *visitorPages) start(c *gin.Context) {
	ctx := c.Request.Context()
	host := routes.StripPort(c.Query("app"))
	ret := auth.SafeReturnPath(c.Query("return"))
	app, err := v.Visitors.AppForHost(ctx, host)
	if errors.Is(err, visitor.ErrUnknownApp) {
		v.page(c, http.StatusNotFound, &visitorPage{Heading: "App not found", Message: "There is no app at this address."})
		return
	}
	if err != nil {
		v.failed(c, err)
		return
	}
	sess, err := v.authSession(c)
	if err != nil && !errors.Is(err, visitor.ErrInvalid) {
		v.failed(c, err)
		return
	}
	if sess == nil {
		next := "/start?" + url.Values{"app": {host}, "return": {ret}}.Encode()
		if all := v.Connectors.All(); v.Accounts == nil && len(all) == 1 {
			// Nothing to choose: straight to the one provider.
			c.Redirect(http.StatusFound, "/login/"+all[0].Method()+"?"+url.Values{"next": {next}}.Encode())
			return
		}
		v.chooser(c, http.StatusOK, next, "", "")
		return
	}
	allowed, err := v.Visitors.Allowed(ctx, &app, sess.Email)
	if err != nil {
		v.failed(c, err)
		return
	}
	if !allowed {
		v.page(c, http.StatusForbidden, &visitorPage{
			Heading: "No access", Email: sess.Email, SignOut: true,
			Message: "You are not allowed to open " + host + ". Ask the app's owners for access, or sign in with another account.",
		})
		return
	}
	code, err := v.Visitors.IssueCode(ctx, &app, host, &sess.row, ret)
	if err != nil {
		v.failed(c, err)
		return
	}
	base := v.Visitors.Base()
	c.Redirect(http.StatusFound, base.Origin(host)+"/_nook/callback?"+url.Values{"code": {code}}.Encode())
}

// visitorSignin is the auth host's sign-in page: the enabled providers and,
// for Nook accounts, the email and password form.
type visitorSignin struct {
	pageData
	Next, Email, Error string
	Providers          []providerButton
	Password           bool
}

// chooser shows the ways to sign in, coming back to next (an auth-host
// path) afterwards.
func (v *visitorPages) chooser(c *gin.Context, status int, next, email, errMsg string) {
	p := &visitorSignin{pageData: pageData{Title: "Sign in"}, Next: auth.SafeReturnPath(next), Email: email, Error: errMsg, Password: v.Accounts != nil}
	for _, conn := range v.Connectors.All() {
		p.Providers = append(p.Providers, providerButton{Method: conn.Method(), Label: conn.Label(),
			URL: "/login/" + conn.Method() + "?" + url.Values{"next": {p.Next}}.Encode()})
	}
	c.Header("Cache-Control", "no-store")
	v.render(c, status, "visitor_signin", p)
}

// login starts a provider's flow with the auth host's callback.
func (v *visitorPages) login(c *gin.Context) {
	ctx := c.Request.Context()
	method := c.Param("method")
	conn, ok := v.Connectors.Get(method)
	if !ok {
		v.page(c, http.StatusNotFound, &visitorPage{Heading: "Sign-in method not available", Message: "This installation does not offer that way to sign in."})
		return
	}
	id, flow, err := v.Flows.Begin(ctx, identity.FlowStart{Method: method, Mode: identity.FlowSignIn, ReturnTo: c.Query("next")})
	if err != nil {
		v.failed(c, err)
		return
	}
	target, err := conn.AuthCodeURL(ctx, flow.State, flow.Nonce, flow.Verifier)
	if err != nil {
		v.Logger.WarnContext(ctx, "identity provider unavailable", "method", method, "error", err.Error())
		v.page(c, http.StatusServiceUnavailable, &visitorPage{Heading: "Sign-in is unavailable",
			Message: conn.Label() + " cannot be reached right now. Please try again in a moment."})
		return
	}
	v.site.SetCookie(c.Writer, identity.FlowCookie, id, time.Now().Add(identity.FlowTTL))
	c.Redirect(http.StatusFound, target)
}

// callback completes a provider flow and gives the auth host a session.
func (v *visitorPages) callback(c *gin.Context) {
	ctx := c.Request.Context()
	method := c.Param("method")
	if method == "" {
		method = identity.MethodOIDC
	}
	flowID, _ := v.site.Cookie(c.Request, identity.FlowCookie)
	v.site.ClearCookie(c.Writer, identity.FlowCookie)
	if c.Query("error") != "" {
		v.page(c, http.StatusBadRequest, &visitorPage{Heading: "Sign-in was canceled", Message: "The provider did not complete the sign-in."})
		return
	}
	conn, known := v.Connectors.Get(method)
	flow, err := v.Flows.Take(ctx, flowID)
	if err != nil && !errors.Is(err, identity.ErrFlowNotFound) {
		v.failed(c, err)
		return
	}
	if err != nil || !known || flow.Method != method {
		v.page(c, http.StatusBadRequest, &visitorPage{Heading: "Sign-in expired",
			Message: "This sign-in attempt has expired or was started in another browser. Open the app again to start over."})
		return
	}
	if subtle.ConstantTimeCompare([]byte(c.Query("state")), []byte(flow.State)) != 1 {
		v.Logger.WarnContext(ctx, "visitor sign-in rejected: state mismatch", "method", method)
		v.page(c, http.StatusBadRequest, &visitorPage{Heading: "Sign-in failed", Message: "The sign-in response did not match the request."})
		return
	}
	code := c.Query("code")
	if code == "" || len(code) > 2048 {
		v.page(c, http.StatusBadRequest, &visitorPage{Heading: "Sign-in failed", Message: "The sign-in response was incomplete."})
		return
	}
	ident, err := conn.Exchange(ctx, code, flow.Verifier, flow.Nonce)
	if err != nil && identity.Unreachable(err) {
		v.Logger.WarnContext(ctx, "identity provider unavailable", "method", method, "error", err.Error())
		v.page(c, http.StatusServiceUnavailable, &visitorPage{Heading: "Sign-in is unavailable",
			Message: conn.Label() + " cannot be reached right now. Open the app again in a moment."})
		return
	}
	if err != nil {
		v.Logger.WarnContext(ctx, "visitor sign-in rejected: code exchange or verification failed", "method", method, "error", err.Error())
		v.page(c, http.StatusBadRequest, &visitorPage{Heading: "Sign-in failed", Message: "The provider's response could not be verified."})
		return
	}
	v.signedIn(c, &ident, flow.ReturnTo)
}

// signedIn gives the auth host a session for ident and goes on.
func (v *visitorPages) signedIn(c *gin.Context, ident *identity.Identity, next string) {
	sess, err := v.Visitors.SignIn(c.Request.Context(), ident, clientIP(c))
	if errors.Is(err, identity.ErrEmailNotVerified) {
		v.page(c, http.StatusForbidden, &visitorPage{Heading: "Email address not verified",
			Message: "Your provider has not verified your email address."})
		return
	}
	if err != nil {
		v.failed(c, err)
		return
	}
	v.site.SetCookie(c.Writer, visitorSessionCookie, sess.Token, sess.ExpiresAt)
	c.Redirect(http.StatusSeeOther, auth.SafeReturnPath(next))
}

// signOut ends the auth host's session (app hosts end theirs at
// /_nook/sign-out and send the visitor here).
func (v *visitorPages) signOut(c *gin.Context) {
	if token, ok := v.site.Cookie(c.Request, visitorSessionCookie); ok {
		if err := v.Visitors.SignOut(c.Request.Context(), token); err != nil {
			v.failed(c, err)
			return
		}
	}
	v.site.ClearCookie(c.Writer, visitorSessionCookie)
	v.page(c, http.StatusOK, &visitorPage{Heading: "Signed out", Message: "You are signed out of the apps of this Nook installation."})
}

func (v *visitorPages) failed(c *gin.Context, err error) {
	v.Logger.ErrorContext(c.Request.Context(), "visitor sign-in failed", "error", err.Error())
	v.page(c, http.StatusInternalServerError, &visitorPage{Heading: "Something went wrong", Message: "Please try again in a moment."})
}

// sessionView is a valid auth-host session.
type sessionView struct {
	row   store.VisitorSession
	Email string
}

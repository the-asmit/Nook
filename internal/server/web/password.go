package web

import (
	"errors"
	"fmt"
	"math"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/the-asmit/nook/internal/apperr"
	"github.com/the-asmit/nook/internal/auth"
	"github.com/the-asmit/nook/internal/identity"
	"github.com/the-asmit/nook/internal/password"
)

// registerPassword mounts the email and password pages.
func (h *Handlers) registerPassword(r gin.IRouter) {
	r.POST("/signin", h.passwordSignIn)
	r.GET("/signin/two-factor", h.twoFactorPage)
	r.POST("/signin/two-factor", h.twoFactorSubmit)
	r.GET("/signup", h.signupPage)
	r.POST("/signup", h.signupSubmit)
	r.GET("/verify", h.verifyPage)
	r.POST("/verify", h.verifySubmit)
	r.GET("/forgot", h.forgotPage)
	r.POST("/forgot", h.forgotSubmit)
	r.GET("/reset", h.resetPage)
	r.POST("/reset", h.resetSubmit)
}

// Form fields are bounded before anything uses them.
const (
	maxEmailField    = 254
	maxPasswordField = 4 * password.MaxLength // characters may take 4 bytes
	maxNameField     = 800
	maxCodeField     = 64
)

// formField returns a bounded form value ("" when too long).
func formField(c *gin.Context, name string, limit int) string {
	v := c.PostForm(name)
	if len(v) > limit {
		return ""
	}
	return v
}

// sameOrigin refuses anonymous form posts from other sites (login CSRF:
// signing someone into an account of the attacker's).
func (h *Handlers) sameOrigin(c *gin.Context) bool {
	if h.Auth.Site().SameOrigin(c.Request) {
		return true
	}
	h.Logger.WarnContext(c.Request.Context(), "form rejected: not from this site")
	h.message(c, http.StatusForbidden, "Request blocked", "This form submission could not be verified. Go back, reload the page and try again.", false)
	return false
}

func (h *Handlers) meta(c *gin.Context) identity.RequestMeta {
	previous, _ := h.Auth.Site().Cookie(c.Request, auth.SessionCookie)
	return identity.RequestMeta{UserAgent: c.Request.UserAgent(), IP: clientIP(c), PreviousSession: previous}
}

// slowDown answers a SlowDownError, or password.ErrBusy (too many
// password checks at once); it reports whether err was one of them.
func (h *Handlers) slowDown(c *gin.Context, err error) bool {
	if errors.Is(err, password.ErrBusy) {
		c.Header("Retry-After", "2")
		h.message(c, http.StatusServiceUnavailable, "Nook is busy", "Too many people are signing in at once. Try again in a few seconds.", false)
		return true
	}
	var s *identity.SlowDownError
	if !errors.As(err, &s) {
		return false
	}
	c.Header("Retry-After", strconv.Itoa(int(math.Ceil(s.Wait.Seconds()))))
	h.message(c, http.StatusTooManyRequests, "Too many attempts",
		"There were too many attempts. Wait "+waitWords(s.Wait)+", then try again.", false)
	return true
}

// waitWords is a wait in words: "30 seconds", "about 4 minutes".
func waitWords(d time.Duration) string {
	if d < time.Minute {
		return fmt.Sprintf("%d seconds", max(1, int(math.Ceil(d.Seconds()))))
	}
	m := int(math.Ceil(d.Minutes()))
	if m == 1 {
		return "a minute"
	}
	return fmt.Sprintf("about %d minutes", m)
}

// passwordSignIn checks an email and password.
func (h *Handlers) passwordSignIn(c *gin.Context) {
	if !h.sameOrigin(c) {
		return
	}
	ctx := c.Request.Context()
	email, ret := formField(c, "email", maxEmailField), auth.SafeReturnPath(c.PostForm("return_to"))
	pw := formField(c, "password", maxPasswordField)
	// An empty field is a typing slip, not a guess: it is answered next to
	// the field and never counts toward the sign-in backoff.
	noEmail, noPassword := strings.TrimSpace(c.PostForm("email")) == "", c.PostForm("password") == ""
	if noEmail || noPassword {
		page := signinPage{pageData: pageData{Title: "Sign in"}, ReturnTo: ret, Providers: h.providers(ret), Password: true, Email: email}
		if noEmail {
			page.EmailError = "Enter your email address."
		}
		if noPassword {
			page.PasswordError = "Enter your password."
		}
		h.render(c, http.StatusUnprocessableEntity, "signin", page)
		return
	}
	out, err := h.Accounts.SignInWithPassword(ctx, email, pw, ret, h.meta(c))
	switch {
	case err == nil:
	case h.slowDown(c, err):
		return
	case errors.Is(err, identity.ErrBadCredentials):
		h.render(c, http.StatusUnauthorized, "signin", signinPage{
			pageData: pageData{Title: "Sign in"}, ReturnTo: ret, Providers: h.providers(ret), Password: true, Email: email,
			Error: "The email address or password is not right. If you signed up recently, confirm your address with the link we sent first.",
		})
		return
	default:
		h.signInRefused(c, err)
		return
	}
	site := h.Auth.Site()
	if out.Pending != "" {
		site.SetCookie(c.Writer, identity.PendingCookie, out.Pending, time.Now().Add(identity.PendingTTL))
		c.Redirect(http.StatusSeeOther, "/signin/two-factor")
		return
	}
	h.signedIn(c, out.Result, ret)
}

// signedIn sets the session cookie and goes on: to setting up two-factor
// if the session is limited to that.
func (h *Handlers) signedIn(c *gin.Context, res *identity.SignInResult, ret string) {
	h.Auth.Site().SetCookie(c.Writer, auth.SessionCookie, res.RawSession, res.Session.AbsoluteExpiresAt)
	if res.Session.TwoFactorSetup {
		ret = "/account/two-factor"
	}
	c.Redirect(http.StatusSeeOther, h.landing(c, res.User.ID, ret))
}

type codePage struct {
	pageData
	Error string
}

func (h *Handlers) twoFactorPage(c *gin.Context) {
	id, _ := h.Auth.Site().Cookie(c.Request, identity.PendingCookie)
	waiting, err := h.Accounts.PendingExists(c.Request.Context(), id, false)
	if err != nil {
		h.Logger.ErrorContext(c.Request.Context(), "read a pending sign-in", "error", err.Error())
		h.message(c, http.StatusInternalServerError, "Something went wrong", "Please try again in a moment.", false)
		return
	}
	if !waiting {
		h.message(c, http.StatusBadRequest, "Sign-in expired", "Sign in again with your email address and password.", true)
		return
	}
	h.render(c, http.StatusOK, "two_factor", codePage{pageData: pageData{Title: "Two-factor"}})
}

func (h *Handlers) twoFactorSubmit(c *gin.Context) {
	if !h.sameOrigin(c) {
		return
	}
	site := h.Auth.Site()
	id, _ := site.Cookie(c.Request, identity.PendingCookie)
	res, ret, err := h.Accounts.CompleteTwoFactor(c.Request.Context(), id, formField(c, "code", maxCodeField), h.meta(c))
	switch {
	case err == nil:
		site.ClearCookie(c.Writer, identity.PendingCookie)
		h.signedIn(c, &res, ret)
	case h.slowDown(c, err):
	case errors.Is(err, identity.ErrWrongCode):
		h.render(c, http.StatusUnauthorized, "two_factor", codePage{pageData: pageData{Title: "Two-factor"},
			Error: "That code is not right. Enter the newest code from your authenticator app, or one of your recovery codes."})
	case errors.Is(err, identity.ErrPendingNotFound):
		site.ClearCookie(c.Writer, identity.PendingCookie)
		h.message(c, http.StatusBadRequest, "Sign-in expired", "Sign in again with your email address and password.", true)
	default:
		h.signInRefused(c, err)
	}
}

type signupPage struct {
	pageData
	Email, Name, Error string
}

func (h *Handlers) signupPage(c *gin.Context) {
	if h.alreadySignedIn(c, "/") {
		return
	}
	h.render(c, http.StatusOK, "signup", signupPage{pageData: pageData{Title: "Create an account"}})
}

func (h *Handlers) signupSubmit(c *gin.Context) {
	if !h.sameOrigin(c) {
		return
	}
	email, name := formField(c, "email", maxEmailField), formField(c, "name", maxNameField)
	page := signupPage{pageData: pageData{Title: "Create an account"}, Email: email, Name: name}
	err := h.Accounts.SignUp(c.Request.Context(), email, name, h.meta(c))
	if h.slowDown(c, err) {
		return
	}
	if e, ok := apperr.As(err); ok && e.Kind == apperr.KindInvalid {
		page.Error = capitalize(e.Message) + "."
		h.render(c, http.StatusBadRequest, "signup", page)
		return
	}
	if err != nil {
		h.Logger.ErrorContext(c.Request.Context(), "sign up", "error", err.Error())
		h.message(c, http.StatusInternalServerError, "Sign-up failed", "Something went wrong. Please try again in a moment.", false)
		return
	}
	h.render(c, http.StatusOK, "sent", sentPage{pageData: pageData{Title: "Check your email"}, Email: email,
		Message: "If this address can have an account here, a link to choose your password is on its way. It works for 24 hours. Nothing is created until you open it."})
}

type sentPage struct {
	pageData
	Email, Message string
}

type tokenPage struct {
	pageData
	Token, Email, Error string
	MinLength           int
}

func (h *Handlers) verifyPage(c *gin.Context) {
	token, ok := h.linkToken(c, verifyCookie, "/verify")
	if !ok {
		return
	}
	pending, err := h.Accounts.PeekVerification(c.Request.Context(), token)
	if err != nil {
		h.linkInvalid(c, err, "/signup", "Sign up again")
		return
	}
	h.render(c, http.StatusOK, "verify", tokenPage{pageData: pageData{Title: "Choose your password"}, Token: token,
		Email: pending.Email, MinLength: password.MinLength})
}

// verifySubmit creates the account with the password chosen on the page:
// only someone who received the email can choose it.
func (h *Handlers) verifySubmit(c *gin.Context) {
	if !h.sameOrigin(c) {
		return
	}
	ctx := c.Request.Context()
	token := formField(c, "token", maxTokenField)
	pw, again := formField(c, "password", maxPasswordField), formField(c, "password_again", maxPasswordField)
	page := tokenPage{pageData: pageData{Title: "Choose your password"}, Token: token, MinLength: password.MinLength}
	pending, err := h.Accounts.PeekVerification(ctx, token)
	if err != nil {
		h.linkInvalid(c, err, "/signup", "Sign up again")
		return
	}
	page.Email = pending.Email
	if pw != again {
		page.Error = "The two passwords are not the same."
		h.render(c, http.StatusBadRequest, "verify", page)
		return
	}
	_, err = h.Accounts.Verify(ctx, token, pw, clientIP(c))
	switch e, isApp := apperr.As(err); {
	case err == nil:
		h.Auth.Site().ClearCookie(c.Writer, verifyCookie)
		h.rememberEmail(c, pending.Email)
		c.Redirect(http.StatusSeeOther, "/signin?notice=verified")
	case h.slowDown(c, err):
	case errors.Is(err, identity.ErrLinkInvalid):
		h.linkInvalid(c, err, "/signup", "Sign up again")
	case isApp && e.Kind == apperr.KindInvalid:
		page.Error = capitalize(e.Message) + "."
		h.render(c, http.StatusBadRequest, "verify", page)
	default:
		h.signInRefused(c, err)
	}
}

// capitalize starts a message with a capital letter.
func capitalize(s string) string {
	if s == "" {
		return s
	}
	b := []byte(s)
	if b[0] >= 'a' && b[0] <= 'z' {
		b[0] -= 'a' - 'A'
	}
	return string(b)
}

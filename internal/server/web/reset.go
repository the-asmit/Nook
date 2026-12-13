package web

// The forgotten-password pages: asking for a reset link and choosing a
// new password with it.

import (
	"errors"
	"net/http"

	"github.com/gin-gonic/gin"

	"github.com/the-asmit/nook/internal/apperr"
	"github.com/the-asmit/nook/internal/auth"
	"github.com/the-asmit/nook/internal/identity"
	"github.com/the-asmit/nook/internal/password"
)

func (h *Handlers) forgotPage(c *gin.Context) {
	h.render(c, http.StatusOK, "forgot", sentPage{pageData: pageData{Title: "Reset your password"}})
}

func (h *Handlers) forgotSubmit(c *gin.Context) {
	if !h.sameOrigin(c) {
		return
	}
	email := formField(c, "email", maxEmailField)
	err := h.Accounts.RequestReset(c.Request.Context(), email, clientIP(c))
	if h.slowDown(c, err) {
		return
	}
	if errors.Is(err, identity.ErrBadEmail) {
		h.render(c, http.StatusBadRequest, "forgot", sentPage{pageData: pageData{Title: "Reset your password"}, Email: email, Message: "Enter a valid email address."})
		return
	}
	if err != nil {
		h.Logger.ErrorContext(c.Request.Context(), "request a password reset", "error", err.Error())
		h.message(c, http.StatusInternalServerError, "Reset failed", "Something went wrong. Please try again in a moment.", false)
		return
	}
	h.render(c, http.StatusOK, "sent", sentPage{pageData: pageData{Title: "Check your email"}, Email: email,
		Message: "If this address has an account with a password, a link to choose a new one is on its way. It works for 30 minutes."})
}

func (h *Handlers) resetPage(c *gin.Context) {
	token, ok := h.linkToken(c, resetCookie, "/reset")
	if !ok {
		return
	}
	email, err := h.Accounts.PeekReset(c.Request.Context(), token)
	if err != nil {
		h.linkInvalid(c, err, "/forgot", "Ask for a new link")
		return
	}
	h.render(c, http.StatusOK, "reset", tokenPage{pageData: pageData{Title: "Choose a new password"}, Token: token, Email: email, MinLength: password.MinLength})
}

func (h *Handlers) resetSubmit(c *gin.Context) {
	if !h.sameOrigin(c) {
		return
	}
	token := formField(c, "token", maxTokenField)
	pw, again := formField(c, "password", maxPasswordField), formField(c, "password_again", maxPasswordField)
	page := tokenPage{pageData: pageData{Title: "Choose a new password"}, Token: token, MinLength: password.MinLength}
	if email, err := h.Accounts.PeekReset(c.Request.Context(), token); err == nil {
		page.Email = email
	}
	if pw != again {
		page.Error = "The two passwords are not the same."
		h.render(c, http.StatusBadRequest, "reset", page)
		return
	}
	err := h.Accounts.Reset(c.Request.Context(), token, pw, clientIP(c))
	switch e, isApp := apperr.As(err); {
	case err == nil:
		site := h.Auth.Site()
		site.ClearCookie(c.Writer, auth.SessionCookie)
		site.ClearCookie(c.Writer, resetCookie)
		h.rememberEmail(c, page.Email)
		c.Redirect(http.StatusSeeOther, "/signin?notice=reset")
	case h.slowDown(c, err):
	case errors.Is(err, identity.ErrLinkInvalid):
		h.linkInvalid(c, err, "/forgot", "Ask for a new link")
	case isApp && e.Kind == apperr.KindInvalid:
		page.Error = capitalize(e.Message) + "."
		h.render(c, http.StatusBadRequest, "reset", page)
	default:
		h.Logger.ErrorContext(c.Request.Context(), "reset a password", "error", err.Error())
		h.message(c, http.StatusInternalServerError, "Reset failed", "Something went wrong. Please try again in a moment.", false)
	}
}

type linkPage struct {
	pageData
	Again, AgainLabel string
}

func (h *Handlers) linkInvalid(c *gin.Context, err error, again, label string) {
	if !errors.Is(err, identity.ErrLinkInvalid) {
		// The link may well be fine: say so, so it is not thrown away.
		h.Logger.ErrorContext(c.Request.Context(), "read an emailed link", "error", err.Error())
		h.message(c, http.StatusInternalServerError, "Something went wrong", "Your link was not used. Please open it again in a moment.", false)
		return
	}
	// The link is spent: its page cannot be reloaded either.
	site := h.Auth.Site()
	site.ClearCookie(c.Writer, verifyCookie)
	site.ClearCookie(c.Writer, resetCookie)
	h.render(c, http.StatusBadRequest, "link_invalid", linkPage{pageData: pageData{Title: "Link no longer valid"}, Again: again, AgainLabel: label})
}

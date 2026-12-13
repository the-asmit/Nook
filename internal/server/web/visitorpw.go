package web

import (
	"errors"
	"math"
	"net/http"
	"strconv"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/the-asmit/nook/internal/identity"
	"github.com/the-asmit/nook/internal/password"
)

// The auth host's email and password sign-in for Nook accounts, with the
// same second-factor step as the control plane's.

// passwordSignIn signs a Nook account in to apps with its password.
func (v *visitorPages) passwordSignIn(c *gin.Context) {
	if !v.site.SameOrigin(c.Request) {
		v.page(c, http.StatusForbidden, &visitorPage{Heading: "Request blocked", Message: "This form submission could not be verified. Open the app again."})
		return
	}
	next, email := c.PostForm("next"), formField(c, "email", maxEmailField)
	out, err := v.Accounts.VisitorSignInWithPassword(c.Request.Context(), email, formField(c, "password", maxPasswordField), next, clientIP(c))
	switch {
	case err == nil:
	case errors.Is(err, identity.ErrBadCredentials):
		v.chooser(c, http.StatusUnauthorized, next, email, "The email address or password is not right.")
		return
	case errors.Is(err, identity.ErrSetUpTwoFactorFirst):
		v.page(c, http.StatusForbidden, &visitorPage{Heading: "Set up two-factor first",
			Message: "This installation requires two-factor for password accounts. Sign in to Nook and set it up, then open the app again."})
		return
	default:
		v.refused(c, err)
		return
	}
	if out.Pending != "" {
		v.site.SetCookie(c.Writer, visitorPendingCookie, out.Pending, time.Now().Add(identity.PendingTTL))
		c.Redirect(http.StatusSeeOther, "/two-factor")
		return
	}
	v.signedIn(c, &out.Identity, next)
}

func (v *visitorPages) twoFactorPage(c *gin.Context) {
	id, _ := v.site.Cookie(c.Request, visitorPendingCookie)
	waiting, err := v.Accounts.PendingExists(c.Request.Context(), id, true)
	if err != nil {
		v.failed(c, err)
		return
	}
	if !waiting {
		v.page(c, http.StatusBadRequest, &visitorPage{Heading: "Sign-in expired", Message: "Open the app again to sign in."})
		return
	}
	c.Header("Cache-Control", "no-store")
	v.render(c, http.StatusOK, "visitor_two_factor", codePage{pageData: pageData{Title: "Two-factor"}})
}

func (v *visitorPages) twoFactorSubmit(c *gin.Context) {
	if !v.site.SameOrigin(c.Request) {
		v.page(c, http.StatusForbidden, &visitorPage{Heading: "Request blocked", Message: "This form submission could not be verified. Open the app again."})
		return
	}
	id, _ := v.site.Cookie(c.Request, visitorPendingCookie)
	ident, next, err := v.Accounts.VisitorCompleteTwoFactor(c.Request.Context(), id, formField(c, "code", maxCodeField), clientIP(c))
	switch {
	case err == nil:
		v.site.ClearCookie(c.Writer, visitorPendingCookie)
		v.signedIn(c, &ident, next)
	case errors.Is(err, identity.ErrWrongCode):
		c.Header("Cache-Control", "no-store")
		v.render(c, http.StatusUnauthorized, "visitor_two_factor", codePage{pageData: pageData{Title: "Two-factor"},
			Error: "That code is not right. Enter the newest code from your authenticator app, or one of your recovery codes."})
	case errors.Is(err, identity.ErrPendingNotFound):
		v.site.ClearCookie(c.Writer, visitorPendingCookie)
		v.page(c, http.StatusBadRequest, &visitorPage{Heading: "Sign-in expired", Message: "Open the app again to sign in."})
	default:
		v.refused(c, err)
	}
}

// refused answers the errors both steps share: too many attempts, too many
// password checks at once, a disabled account, or a failure.
func (v *visitorPages) refused(c *gin.Context, err error) {
	var slow *identity.SlowDownError
	switch {
	case errors.As(err, &slow):
		c.Header("Retry-After", strconv.Itoa(int(math.Ceil(slow.Wait.Seconds()))))
		v.page(c, http.StatusTooManyRequests, &visitorPage{Heading: "Too many attempts", Message: "Wait " + waitWords(slow.Wait) + ", then try again."})
	case errors.Is(err, password.ErrBusy):
		c.Header("Retry-After", "2")
		v.page(c, http.StatusServiceUnavailable, &visitorPage{Heading: "Nook is busy", Message: "Too many people are signing in at once. Try again in a few seconds."})
	case errors.Is(err, identity.ErrUserDisabled):
		v.page(c, http.StatusForbidden, &visitorPage{Heading: "Account disabled", Message: "Your Nook account has been disabled."})
	default:
		v.failed(c, err)
	}
}

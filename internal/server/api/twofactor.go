package api

// Two-factor for password sign-ins: setting it up, recovery codes,
// turning it off.

import (
	"net/http"

	"github.com/gin-gonic/gin"
)

// TwoFactorSetupView is a new authenticator secret.
type TwoFactorSetupView struct {
	// Key is the secret for typing in; QR the QR code's rows ("1" dark).
	Key string   `json:"key"`
	URI string   `json:"uri"`
	QR  []string `json:"qr"`
}

// enrollAllowed lets a session set up two-factor: one limited to doing
// exactly that, or one signed in recently (a stolen session must not be
// able to tie the account to the thief's authenticator).
func (h *V1) enrollAllowed(c *gin.Context) bool {
	return principal(c).TwoFactorSetup || h.requireRecentSignIn(c)
}

func (h *V1) beginTwoFactor(c *gin.Context) {
	a := h.accounts(c)
	if a == nil || !h.enrollAllowed(c) {
		return
	}
	p := principal(c)
	setup, err := a.BeginTwoFactor(c.Request.Context(), &p.User)
	if err != nil {
		writeError(c, h.Logger, err)
		return
	}
	c.Header("Cache-Control", "no-store")
	c.JSON(http.StatusOK, TwoFactorSetupView{Key: setup.Key, URI: setup.URI, QR: setup.QR})
}

// EnableTwoFactorRequest confirms the new secret with a code from it.
type EnableTwoFactorRequest struct {
	Code string `json:"code"`
}

// RecoveryCodesView are new recovery codes, shown once.
type RecoveryCodesView struct {
	RecoveryCodes []string `json:"recovery_codes"`
}

func (h *V1) enableTwoFactor(c *gin.Context) {
	a := h.accounts(c)
	var req EnableTwoFactorRequest
	if a == nil || !h.enrollAllowed(c) || !decodeJSON(c, &req) {
		return
	}
	codes, err := a.EnableTwoFactor(c.Request.Context(), principal(c).User.ID, principal(c).CredentialID, req.Code, clientIP(c))
	if err != nil {
		writeError(c, h.Logger, err)
		return
	}
	c.Header("Cache-Control", "no-store")
	c.JSON(http.StatusOK, RecoveryCodesView{RecoveryCodes: codes})
}

func (h *V1) disableTwoFactor(c *gin.Context) {
	a := h.accounts(c)
	if a == nil || !h.requireRecentSignIn(c) {
		return
	}
	if err := a.DisableTwoFactor(c.Request.Context(), principal(c), clientIP(c)); err != nil {
		writeError(c, h.Logger, err)
		return
	}
	c.Status(http.StatusNoContent)
}

func (h *V1) renewRecoveryCodes(c *gin.Context) {
	a := h.accounts(c)
	if a == nil || !h.requireRecentSignIn(c) {
		return
	}
	codes, err := a.RenewRecoveryCodes(c.Request.Context(), principal(c).User.ID, clientIP(c))
	if err != nil {
		writeError(c, h.Logger, err)
		return
	}
	c.Header("Cache-Control", "no-store")
	c.JSON(http.StatusOK, RecoveryCodesView{RecoveryCodes: codes})
}

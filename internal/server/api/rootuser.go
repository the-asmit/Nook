package api

import (
	"net/http"

	"github.com/gin-gonic/gin"

	"github.com/the-asmit/nook/internal/apperr"
)

// RunAsRootRequest allows (or stops allowing) an app's image to run as
// root.
type RunAsRootRequest struct {
	Allowed *bool `json:"allowed"`
}

// setRunAsRoot is for instance administrators only (the admin group).
func (h *V1) setRunAsRoot(c *gin.Context) {
	var req RunAsRootRequest
	if !decodeJSON(c, &req) {
		return
	}
	if req.Allowed == nil {
		writeError(c, h.Logger, apperr.Invalid("invalid_body", `"allowed" is required`))
		return
	}
	app, err := h.Apps.SetRunAsRootAllowed(c.Request.Context(), actor(c), c.Param("slug"), c.Param("app"), *req.Allowed)
	if err != nil {
		writeError(c, h.Logger, err)
		return
	}
	c.JSON(http.StatusOK, h.appView(c.Param("slug"), &app))
}

package api

import "github.com/gin-gonic/gin"

// requireMember resolves the workspace in the path through the caller's
// membership before any handler runs: a non-member gets the same 404 for
// every route and request body, as for a workspace that does not exist.
// Handlers still resolve it again inside their own transactions; this
// only fixes the order of the checks.
func (h *V1) requireMember(c *gin.Context) {
	if _, err := h.Workspaces.Get(c.Request.Context(), actor(c), c.Param("slug")); err != nil {
		writeError(c, h.Logger, err) // aborts the chain
		return
	}
	c.Next()
}

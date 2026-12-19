package api

import (
	"encoding/json"
	"net/http"
	"time"
	"uuid"

	"github.com/gin-gonic/gin"

	"github.com/the-asmit/nook/internal/apperr"
	"github.com/the-asmit/nook/internal/audit"
	"github.com/the-asmit/nook/internal/store"
	"github.com/the-asmit/nook/internal/workspace"
)

// AuditActorView is the person who acted; absent when Nook acted itself
// (an eviction, a scheduled cleanup).
type AuditActorView struct {
	ID    uuid.UUID `json:"id"`
	Email string    `json:"email"`
	Name  string    `json:"name"`
}

// AuditEntryView is one audit log entry.
type AuditEntryView struct {
	ID        uuid.UUID `json:"id"`
	CreatedAt time.Time `json:"created_at"`
	// Workspace is the slug of the workspace the entry belongs to, if any
	// (null for installation-wide actions and deleted workspaces).
	Workspace  *string         `json:"workspace"`
	Actor      *AuditActorView `json:"actor"`
	Action     string          `json:"action"`
	TargetType string          `json:"target_type"`
	TargetID   string          `json:"target_id"`
	// Metadata holds the action's details; never a secret.
	Metadata json.RawMessage `json:"metadata"`
	// IP is the address the action came from (instance administrators
	// only).
	IP *string `json:"ip"`
}

// instanceOnlyMetadata are metadata keys a workspace's own view leaves
// out because they describe another workspace: an eviction names the app
// it made room for, which may belong to anyone.
var instanceOnlyMetadata = []string{"for_app"}

func auditEntryView(r *store.ListAuditEntriesRow, instance bool) AuditEntryView {
	v := AuditEntryView{
		ID: r.ID, CreatedAt: r.CreatedAt, Workspace: r.WorkspaceSlug,
		Action: r.Action, TargetType: r.TargetType, TargetID: r.TargetID, Metadata: r.Metadata,
	}
	if r.ActorUserID != nil {
		a := AuditActorView{ID: *r.ActorUserID}
		if r.ActorEmail != nil {
			a.Email = *r.ActorEmail
		}
		if r.ActorName != nil {
			a.Name = *r.ActorName
		}
		v.Actor = &a
	}
	if instance {
		if r.Ip != nil {
			ip := r.Ip.String()
			v.IP = &ip
		}
		return v
	}
	var meta map[string]json.RawMessage
	if json.Unmarshal(r.Metadata, &meta) == nil {
		for _, k := range instanceOnlyMetadata {
			delete(meta, k)
		}
		if raw, err := json.Marshal(meta); err == nil {
			v.Metadata = raw
		}
	}
	return v
}

var (
	errInvalidTime            = apperr.Invalid("invalid_time", "since and until must be RFC 3339 times")
	errInvalidWorkspaceFilter = apperr.Invalid("invalid_workspace", "workspace must be a workspace's slug")
)

// auditFilter reads the filters and the page position shared by both
// audit log endpoints.
func auditFilter(c *gin.Context) (audit.Filter, int32, error) {
	var cur idCursor
	limit, err := pageParams(c, &cur)
	if err != nil {
		return audit.Filter{}, 0, err
	}
	f := audit.Filter{ActorEmail: c.Query("actor"), Action: c.Query("action"), App: c.Query("app")}
	if cur.ID != (uuid.UUID{}) {
		f.Before = &cur.ID
	}
	for name, dst := range map[string]**time.Time{"since": &f.Since, "until": &f.Until} {
		s := c.Query(name)
		if s == "" {
			continue
		}
		t, err := time.Parse(time.RFC3339, s)
		if err != nil {
			return audit.Filter{}, 0, errInvalidTime
		}
		*dst = &t
	}
	if err := f.Validate(); err != nil {
		return audit.Filter{}, 0, err
	}
	return f, limit, nil
}

func auditPage(c *gin.Context, rows []store.ListAuditEntriesRow, limit int32, instance bool) {
	c.JSON(http.StatusOK, page(rows, limit,
		func(r *store.ListAuditEntriesRow) AuditEntryView { return auditEntryView(r, instance) },
		func(r *store.ListAuditEntriesRow) any { return idCursor{ID: r.ID} }))
}

func (h *V1) workspaceAuditLog(c *gin.Context) {
	f, limit, err := auditFilter(c)
	if err != nil {
		writeError(c, h.Logger, err)
		return
	}
	rows, err := h.Workspaces.AuditLog(c.Request.Context(), actor(c), c.Param("slug"), &f, limit+1)
	if err != nil {
		writeError(c, h.Logger, err)
		return
	}
	auditPage(c, rows, limit, false)
}

func (h *V1) adminAuditLog(c *gin.Context) {
	f, limit, err := auditFilter(c)
	if err != nil {
		writeError(c, h.Logger, err)
		return
	}
	ctx := c.Request.Context()
	if slug := c.Query("workspace"); slug != "" {
		if !workspace.ValidSlug(slug) {
			writeError(c, h.Logger, errInvalidWorkspaceFilter)
			return
		}
		ws, lookupErr := h.Store.GetWorkspaceBySlug(ctx, slug)
		if store.IsNotFound(lookupErr) {
			// No such workspace (any more): nothing of it to show.
			auditPage(c, nil, limit, true)
			return
		}
		if lookupErr != nil {
			writeError(c, h.Logger, lookupErr)
			return
		}
		f.WorkspaceID = &ws.ID
	}
	rows, err := audit.List(ctx, h.Store.Queries, &f, limit+1)
	if err != nil {
		writeError(c, h.Logger, err)
		return
	}
	auditPage(c, rows, limit, true)
}

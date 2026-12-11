package apps

import (
	"context"
	"fmt"

	"github.com/the-asmit/nook/internal/apperr"
	"github.com/the-asmit/nook/internal/audit"
	"github.com/the-asmit/nook/internal/store"
	"github.com/the-asmit/nook/internal/workspace"
)

// SetRunAsRootAllowed lets an app's image run as root (or stops letting
// it). Only instance administrators may call it (the route checks); the
// rollout refuses root images of every other app at release.
func (s *Service) SetRunAsRootAllowed(ctx context.Context, actor workspace.Actor, wsSlug, appSlug string, allowed bool) (store.App, error) {
	ws, err := s.workspaceBySlug(ctx, wsSlug)
	if err != nil {
		return store.App{}, err
	}
	var out store.App
	err = s.store.InTx(ctx, func(q *store.Queries) error {
		app, getErr := q.GetApp(ctx, store.GetAppParams{WorkspaceID: ws.ID, Slug: appSlug})
		if store.IsNotFound(getErr) {
			return apperr.NotFound("app not found")
		}
		if getErr != nil {
			return fmt.Errorf("look up app: %w", getErr)
		}
		out, getErr = q.SetRunAsRootAllowed(ctx, store.SetRunAsRootAllowedParams{ID: app.ID, Allowed: allowed})
		if getErr != nil {
			return fmt.Errorf("set run as root: %w", getErr)
		}
		if app.RunAsRootAllowed == allowed {
			return nil // nothing changed, nothing to audit
		}
		return audit.Record(ctx, q, &audit.Entry{
			WorkspaceID: &ws.ID, ActorID: &actor.UserID, IP: actor.IP,
			Action: audit.ActionAppAllowRoot, TargetType: audit.TargetApp, TargetID: app.ID.String(),
			Metadata: map[string]any{"app": app.Slug, "allowed": allowed},
		})
	})
	return out, err
}

package workspace

import (
	"context"

	"github.com/the-asmit/nook/internal/apperr"
	"github.com/the-asmit/nook/internal/audit"
	"github.com/the-asmit/nook/internal/store"
)

// AuditLog lists the workspace's audit entries, newest first (admins and
// owners). The workspace is resolved through the caller's membership, so a
// non-member gets not found; f's workspace is ignored (this one is used).
func (s *Service) AuditLog(ctx context.Context, actor Actor, slug string, f *audit.Filter, limit int32) ([]store.ListAuditEntriesRow, error) {
	v, err := lookup(ctx, s.store.Queries, actor, slug)
	if err != nil {
		return nil, err
	}
	if !atLeast(v.Role, store.WorkspaceRoleAdmin) {
		return nil, apperr.Forbidden("only admins and owners can see the audit log")
	}
	scoped := *f
	scoped.WorkspaceID = &v.Workspace.ID
	return audit.List(ctx, s.store.Queries, &scoped, limit)
}

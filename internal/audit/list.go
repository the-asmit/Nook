package audit

import (
	"context"
	"fmt"
	"regexp"
	"strings"
	"time"
	"uuid"

	"github.com/the-asmit/nook/internal/apperr"
	"github.com/the-asmit/nook/internal/store"
)

// Filter narrows a read of the audit log. Zero values match everything.
type Filter struct {
	// WorkspaceID keeps one workspace's entries.
	WorkspaceID *uuid.UUID
	// ActorEmail keeps the entries of the person with this address.
	ActorEmail string
	// Action is one action ("deployment.rollback") or an area, the part
	// before the dot ("deployment"), which keeps all of its actions.
	Action string
	// App keeps the entries about the app with this slug, including those
	// of a deleted app of that name.
	App string
	// Since and Until bound created_at: Since <= t < Until.
	Since, Until *time.Time
	// Before continues a listing after the entry with this ID.
	Before *uuid.UUID
}

var (
	actionPattern = regexp.MustCompile(`^[a-z_]{1,32}(\.[a-z_]{1,32})?$`)
	// Loose on purpose: the filter only ever matches, so this bounds the
	// input rather than repeating the app slug rules.
	appPattern = regexp.MustCompile(`^[a-z0-9][a-z0-9-]{0,62}$`)
)

// maxEmail is the longest address the filter accepts (RFC 5321).
const maxEmail = 254

// Validate rejects malformed or oversized filters.
func (f *Filter) Validate() error {
	if f.Action != "" && !actionPattern.MatchString(f.Action) {
		return apperr.Invalid("invalid_action", `action must be an action such as "app.create" or an area such as "app"`)
	}
	if f.App != "" && !appPattern.MatchString(f.App) {
		return apperr.Invalid("invalid_app", "app must be an app's slug")
	}
	if len(f.ActorEmail) > maxEmail || strings.ContainsAny(f.ActorEmail, " \t\r\n") {
		return apperr.Invalid("invalid_actor", "actor must be an email address")
	}
	if f.Since != nil && f.Until != nil && !f.Since.Before(*f.Until) {
		return apperr.Invalid("invalid_range", "since must be before until")
	}
	return nil
}

// List returns up to limit entries matching f, newest first.
func List(ctx context.Context, q *store.Queries, f *Filter, limit int32) ([]store.ListAuditEntriesRow, error) {
	if err := f.Validate(); err != nil {
		return nil, err
	}
	p := store.ListAuditEntriesParams{
		WorkspaceID: f.WorkspaceID, ActorEmail: f.ActorEmail, App: f.App,
		Since: f.Since, Until: f.Until, BeforeID: f.Before, RowLimit: limit,
	}
	if strings.Contains(f.Action, ".") {
		p.Action = f.Action
	} else {
		p.Area = f.Action
	}
	rows, err := q.ListAuditEntries(ctx, p)
	if err != nil {
		return nil, fmt.Errorf("list audit entries: %w", err)
	}
	return rows, nil
}

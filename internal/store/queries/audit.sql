-- name: InsertAuditEntry :exec
INSERT INTO audit_log (workspace_id, actor_user_id, action, target_type, target_id, metadata, ip)
VALUES (@workspace_id, @actor_user_id, @action, @target_type, @target_id, @metadata, @ip);

-- name: ListAuditEntries :many
-- Newest first (ids are UUIDv7, so time-ordered), one page after
-- before_id. Empty filters match everything. An app is matched by slug:
-- entries about the app itself carry it as "slug", the rest as "app", so a
-- deleted app's history stays findable.
SELECT a.id, a.workspace_id, w.slug AS workspace_slug, a.actor_user_id,
       u.email AS actor_email, u.name AS actor_name,
       a.action, a.target_type, a.target_id, a.metadata, a.ip, a.created_at
FROM audit_log a
LEFT JOIN users u ON u.id = a.actor_user_id
LEFT JOIN workspaces w ON w.id = a.workspace_id
WHERE (sqlc.narg(workspace_id)::uuid IS NULL OR a.workspace_id = sqlc.narg(workspace_id)::uuid)
  AND (@actor_email::citext = '' OR u.email = @actor_email::citext)
  AND (@action::text = '' OR a.action = @action::text)
  AND (@area::text = '' OR split_part(a.action, '.', 1) = @area::text)
  AND (@app::text = '' OR a.metadata->>'app' = @app::text
       OR (a.target_type = 'app' AND a.metadata->>'slug' = @app::text))
  AND (sqlc.narg(since)::timestamptz IS NULL OR a.created_at >= sqlc.narg(since)::timestamptz)
  AND (sqlc.narg(until)::timestamptz IS NULL OR a.created_at < sqlc.narg(until)::timestamptz)
  AND (sqlc.narg(before_id)::uuid IS NULL OR a.id < sqlc.narg(before_id)::uuid)
ORDER BY a.id DESC
LIMIT @row_limit;

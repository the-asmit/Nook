-- Read-only summaries for the dashboard's overview pages.

-- name: ListWorkspaceUsage :many
-- One page of workspaces (instance admins) with their quota override, if
-- any, and what they use: apps, memory reserved by running instances,
-- databases and builds in progress.
SELECT w.id, w.slug, w.name, (w.personal_owner_id IS NOT NULL)::boolean AS personal, w.created_at,
    (SELECT count(*) FROM memberships m WHERE m.workspace_id = w.id)::bigint AS members,
    (SELECT count(*) FROM apps a WHERE a.workspace_id = w.id AND a.deleted_at IS NULL)::bigint AS apps,
    (SELECT coalesce(sum(i.memory_mb), 0) FROM app_instances i
     WHERE i.workspace_id = w.id AND i.state IN ('starting', 'healthy', 'unhealthy', 'stopping'))::bigint AS memory_mb,
    (SELECT count(*) FROM app_databases d JOIN apps a ON a.id = d.app_id
     WHERE a.workspace_id = w.id AND a.deleted_at IS NULL)::bigint AS databases,
    (SELECT count(*) FROM deployments dp JOIN apps a ON a.id = dp.app_id
     WHERE a.workspace_id = w.id AND dp.status = 'building')::bigint AS builds,
    q.max_apps, q.max_concurrent_builds, q.max_memory_mb, q.max_databases
FROM workspaces w
LEFT JOIN workspace_quotas q ON q.workspace_id = w.id
WHERE w.slug > @after_slug
ORDER BY w.slug
LIMIT @row_limit;

-- name: GetWorkspaceUsage :one
-- What one workspace uses (its members see it on the apps list), with its
-- quota override, if any. Callers resolve the workspace through the
-- caller's membership first.
SELECT
    (SELECT count(*) FROM apps a WHERE a.workspace_id = w.id AND a.deleted_at IS NULL)::bigint AS apps,
    (SELECT coalesce(sum(i.memory_mb), 0) FROM app_instances i
     WHERE i.workspace_id = w.id AND i.state IN ('starting', 'healthy', 'unhealthy', 'stopping'))::bigint AS memory_mb,
    (SELECT count(*) FROM app_databases d JOIN apps a ON a.id = d.app_id
     WHERE a.workspace_id = w.id AND a.deleted_at IS NULL)::bigint AS databases,
    (SELECT count(*) FROM deployments dp JOIN apps a ON a.id = dp.app_id
     WHERE a.workspace_id = w.id AND dp.status = 'building')::bigint AS builds,
    q.max_apps, q.max_concurrent_builds, q.max_memory_mb, q.max_databases
FROM workspaces w
LEFT JOIN workspace_quotas q ON q.workspace_id = w.id
WHERE w.id = @workspace_id;

-- name: ListWorkspaceDatabases :many
-- The databases of a workspace's apps, ordered by app.
SELECT sqlc.embed(a), sqlc.embed(d)
FROM app_databases d
JOIN apps a ON a.id = d.app_id
WHERE a.workspace_id = @workspace_id AND a.deleted_at IS NULL
ORDER BY a.slug COLLATE natural_order;

-- name: CountAppsByState :one
-- Every app by what it is doing: running (its live instance is healthy),
-- sleeping, crashed (its live instance crashed or failed) and stopped, and
-- the memory sleeping apps released.
SELECT count(*)::bigint AS total,
    count(*) FILTER (WHERE a.desired_state = 'running' AND a.sleeping_since IS NULL AND inst.state = 'healthy')::bigint AS running,
    count(*) FILTER (WHERE a.desired_state = 'running' AND a.sleeping_since IS NOT NULL)::bigint AS sleeping,
    count(*) FILTER (WHERE a.desired_state = 'running' AND a.sleeping_since IS NULL AND inst.state IN ('crashed', 'failed'))::bigint AS crashed,
    count(*) FILTER (WHERE a.desired_state = 'stopped')::bigint AS stopped,
    coalesce(sum(a.memory_mb) FILTER (WHERE a.desired_state = 'running' AND a.sleeping_since IS NOT NULL), 0)::bigint AS sleeping_memory_mb
FROM apps a
LEFT JOIN app_instances inst ON inst.id = (
    SELECT i.id FROM app_instances i WHERE i.deployment_id = a.current_deployment_id
    ORDER BY i.created_at DESC LIMIT 1
)
WHERE a.deleted_at IS NULL;

-- name: SummarizeNodes :one
-- Live nodes by state, their memory and what instances reserve on them.
SELECT count(*)::bigint AS total,
    count(*) FILTER (WHERE n.status = 'ready' AND NOT n.draining)::bigint AS ready,
    count(*) FILTER (WHERE n.draining)::bigint AS draining,
    count(*) FILTER (WHERE n.status = 'suspect')::bigint AS suspect,
    count(*) FILTER (WHERE n.status = 'dead')::bigint AS dead,
    count(*) FILTER (WHERE n.status = 'joining')::bigint AS joining,
    coalesce(sum(n.memory_total_bytes), 0)::bigint AS memory_total_bytes,
    (SELECT coalesce(sum(i.memory_mb), 0) FROM app_instances i
     WHERE i.state IN ('starting', 'healthy', 'unhealthy', 'stopping'))::bigint AS reserved_memory_mb
FROM nodes n
WHERE n.removed_at IS NULL;

-- name: ListRecentNodeEvents :many
-- The latest node state changes, with the node's name.
SELECT e.id, e.node_id, coalesce(n.name, '')::text AS node_name, e.from_status, e.to_status, e.reason, e.created_at
FROM node_events e
LEFT JOIN nodes n ON n.id = e.node_id
ORDER BY e.id DESC
LIMIT @row_limit;

-- name: ListRecentRelocations :many
-- The latest instances started to replace others: failover from a dead
-- node or a move off a draining node.
SELECT i.cause, i.cause_at, i.node_name, a.slug AS app_slug, w.slug AS workspace_slug
FROM app_instances i
JOIN apps a ON a.id = i.app_id
JOIN workspaces w ON w.id = i.workspace_id
WHERE i.cause IN ('failover', 'drain') AND i.cause_at IS NOT NULL
ORDER BY i.cause_at DESC
LIMIT @row_limit;

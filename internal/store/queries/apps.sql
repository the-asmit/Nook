-- name: GetWorkspaceQuota :one
SELECT * FROM workspace_quotas WHERE workspace_id = @workspace_id;

-- name: UpsertWorkspaceQuota :one
INSERT INTO workspace_quotas (workspace_id, max_apps, max_concurrent_builds, max_memory_mb, max_databases, updated_by, updated_at)
VALUES (@workspace_id, @max_apps, @max_concurrent_builds, @max_memory_mb, @max_databases, @updated_by, now())
ON CONFLICT (workspace_id) DO UPDATE
SET max_apps = EXCLUDED.max_apps, max_concurrent_builds = EXCLUDED.max_concurrent_builds,
    max_memory_mb = EXCLUDED.max_memory_mb, max_databases = EXCLUDED.max_databases,
    updated_by = EXCLUDED.updated_by, updated_at = now()
RETURNING *;

-- name: GetWorkspaceBySlug :one
-- Instance administrators manage quotas of any workspace.
SELECT * FROM workspaces WHERE slug = @slug;

-- name: CountLiveApps :one
SELECT count(*) FROM apps WHERE workspace_id = @workspace_id AND deleted_at IS NULL;

-- name: CountApps :one
-- Includes deleted apps whose images and data are not purged yet.
SELECT count(*) FROM apps WHERE workspace_id = @workspace_id;

-- name: CreateApp :one
INSERT INTO apps (workspace_id, slug, name, created_by, port, health_check_path, memory_mb, cpu_millicores,
                  startup_timeout_seconds, read_only_rootfs, sleep_after_seconds)
VALUES (@workspace_id, @slug, @name, @created_by, @port, @health_check_path, @memory_mb, @cpu_millicores,
        @startup_timeout_seconds, @read_only_rootfs, @sleep_after_seconds)
RETURNING *;

-- name: GetApp :one
-- Live app by slug within a workspace the caller already resolved through
-- their membership.
SELECT * FROM apps WHERE workspace_id = @workspace_id AND slug = @slug AND deleted_at IS NULL;

-- name: GetAppByID :one
SELECT * FROM apps WHERE id = @id;

-- name: NextDeploymentNumber :one
-- Takes the next number under the app row's lock (concurrent deploys
-- queue up here and get consecutive numbers).
UPDATE apps SET next_deployment_number = next_deployment_number + 1
WHERE id = @id AND deleted_at IS NULL
RETURNING (next_deployment_number - 1)::integer AS number;

-- name: SoftDeleteApp :one
UPDATE apps SET deleted_at = now() WHERE id = @id AND deleted_at IS NULL RETURNING *;

-- name: ListDeletedApps :many
-- Deleted apps whose instances have all stopped.
SELECT * FROM apps a
WHERE a.deleted_at IS NOT NULL
  AND NOT EXISTS (
      SELECT 1 FROM app_instances i
      WHERE i.app_id = a.id AND i.state IN ('starting', 'healthy', 'unhealthy', 'stopping')
  )
ORDER BY a.deleted_at
LIMIT @row_limit;

-- name: PurgeApp :exec
-- Removes a deleted app with its deployments and builds once its images,
-- sources and logs are gone.
DELETE FROM apps WHERE id = @id AND deleted_at IS NOT NULL;

-- name: CreateDeployment :one
INSERT INTO deployments (app_id, number, status, source_key, source_sha256, source_size, upload_expires_at, created_by)
VALUES (@app_id, @number, 'pending', @source_key, @source_sha256, @source_size, @upload_expires_at, @created_by)
RETURNING *;

-- name: MarkDeploymentUploading :one
UPDATE deployments SET status = 'uploading', uploading_at = now()
WHERE id = @id AND status = 'pending'
RETURNING *;

-- name: GetDeployment :one
SELECT * FROM deployments WHERE app_id = @app_id AND number = @number;

-- name: GetDeploymentByID :one
SELECT * FROM deployments WHERE id = @id;

-- name: LockDeployment :one
SELECT * FROM deployments WHERE id = @id FOR UPDATE;

-- name: ListDeployments :many
SELECT * FROM deployments
WHERE app_id = @app_id AND number < @before_number
ORDER BY number DESC
LIMIT @row_limit;

-- name: QueueDeployment :one
-- The upload was verified: the deployment enters the build queue.
UPDATE deployments SET status = 'queued', queued_at = now(), enqueued_at = now()
WHERE id = @id AND status IN ('pending', 'uploading')
RETURNING *;

-- name: NewerQueuedExists :one
SELECT EXISTS (
    SELECT 1 FROM deployments
    WHERE app_id = @app_id AND number > @number AND status = 'queued'
) AS newer;

-- name: SupersedeQueued :many
-- A newer deploy replaces older ones still waiting in the queue.
UPDATE deployments
SET status = 'cancelled', cancelled_at = now(), failure_reason = @reason
WHERE app_id = @app_id AND number < @number AND status = 'queued'
RETURNING id, number;

-- name: CancelWaitingDeployment :one
-- Cancels a deployment that has not started building.
UPDATE deployments
SET status = 'cancelled', cancelled_at = now(), failure_reason = @reason
WHERE id = @id AND status IN ('pending', 'uploading', 'queued')
RETURNING *;

-- name: RequestCancel :one
UPDATE deployments SET cancel_requested_at = coalesce(cancel_requested_at, now())
WHERE id = @id AND status = 'building'
RETURNING *;

-- name: MarkEnqueued :exec
UPDATE deployments SET enqueued_at = now() WHERE id = @id;

-- name: StartBuilding :one
UPDATE deployments SET status = 'building', building_at = coalesce(building_at, now())
WHERE id = @id AND status = 'queued'
RETURNING *;

-- name: RequeueDeployment :one
-- An attempt failed for infrastructure reasons; the deployment waits for
-- another node.
UPDATE deployments SET status = 'queued'
WHERE id = @id AND status = 'building'
RETURNING *;

-- name: MarkBuilt :one
UPDATE deployments SET status = 'built', built_at = now(), image_digest = @image_digest
WHERE id = @id AND status = 'building'
RETURNING *;

-- name: MarkFailed :one
UPDATE deployments SET status = 'failed', failed_at = now(), failure_reason = @reason
WHERE id = @id AND status IN ('pending', 'uploading', 'queued', 'building')
RETURNING *;

-- name: MarkCancelled :one
UPDATE deployments SET status = 'cancelled', cancelled_at = now(), failure_reason = @reason
WHERE id = @id AND status IN ('queued', 'building')
RETURNING *;

-- name: ListUnownedActiveDeployments :many
-- Deployments still moving (queued, building, waiting for or in their
-- rollout) not re-added to the queue recently; the janitor re-enqueues
-- them in case their queue entry was lost.
-- (Built deployments of stopped apps wait for `nook apps start`.)
SELECT d.* FROM deployments d JOIN apps a ON a.id = d.app_id
WHERE (d.status IN ('queued', 'building', 'deploying') OR (d.status = 'built' AND a.desired_state = 'running'))
  AND (d.enqueued_at IS NULL OR d.enqueued_at < @before)
ORDER BY d.created_at
LIMIT @row_limit;

-- name: ListAbandonedUploads :many
SELECT * FROM deployments
WHERE status IN ('pending', 'uploading') AND upload_expires_at < @before
ORDER BY created_at
LIMIT @row_limit;

-- name: ListImagesBeyondRetention :many
-- Images beyond the newest @keep deployments with an image per app,
-- oldest first. Images being released or live are never candidates, and
-- neither is the app's current deployment. (A built deployment that far
-- back is never released: starting an app releases its newest one.)
SELECT id, app_id, number, image_digest FROM (
    SELECT d.id, d.app_id, d.number, d.image_digest, d.status,
           row_number() OVER (PARTITION BY d.app_id ORDER BY d.number DESC) AS rank
    FROM deployments d
    WHERE d.image_digest IS NOT NULL AND d.image_deleted_at IS NULL
) ranked
WHERE rank > @keep::bigint
  AND status NOT IN ('deploying', 'live')
  AND NOT EXISTS (SELECT 1 FROM apps a WHERE a.current_deployment_id = ranked.id)
ORDER BY number
LIMIT @row_limit;

-- name: ListImagesOfApp :many
SELECT id, number, image_digest FROM deployments
WHERE app_id = @app_id AND image_digest IS NOT NULL AND image_deleted_at IS NULL;

-- name: MarkImageDeleted :exec
UPDATE deployments SET image_deleted_at = now() WHERE id = @id;

-- name: ListExpiredSources :many
-- Source archives of finished deployments older than the retention window.
SELECT id, source_key FROM deployments
WHERE source_deleted_at IS NULL AND created_at < @before
  AND status NOT IN ('pending', 'uploading', 'queued', 'building')
LIMIT @row_limit;

-- name: ListSourcesOfApp :many
SELECT id, source_key FROM deployments WHERE app_id = @app_id AND source_deleted_at IS NULL;

-- name: MarkSourceDeleted :exec
UPDATE deployments SET source_deleted_at = now() WHERE id = @id;

-- name: IsRecordedImage :one
-- Whether a digest is the image of a deployment (so it must not be
-- garbage-collected as a stray push, nor deleted while another
-- deployment releases it again).
SELECT EXISTS (
    SELECT 1 FROM deployments WHERE app_id = @app_id AND image_digest = @image_digest AND image_deleted_at IS NULL
) AS recorded;

-- name: UpdateAppSettings :one
UPDATE apps
SET port = @port, health_check_path = @health_check_path, memory_mb = @memory_mb,
    cpu_millicores = @cpu_millicores, startup_timeout_seconds = @startup_timeout_seconds,
    read_only_rootfs = @read_only_rootfs, sleep_after_seconds = @sleep_after_seconds
WHERE id = @id AND deleted_at IS NULL
RETURNING *;

-- name: LockApp :one
SELECT * FROM apps WHERE id = @id FOR UPDATE;

-- name: SetDesiredState :one
UPDATE apps SET desired_state = @desired_state, desired_state_at = now()
WHERE id = @id AND deleted_at IS NULL
RETURNING *;

-- name: SetCurrentDeployment :exec
UPDATE apps SET current_deployment_id = @deployment_id WHERE id = @id;

-- name: ListAppSummaries :many
-- One page of apps with what the apps list shows: the live deployment's
-- number and its newest instance's state, the newest deployment (numbers
-- are consecutive) and who started it, and whether the app has a ready
-- database.
SELECT sqlc.embed(a),
    live.number AS live_number,
    inst.state AS live_instance_state,
    latest.number AS latest_number,
    latest.status AS latest_status,
    latest.created_at AS latest_created_at,
    creator.email AS latest_created_by,
    latest.nook_cause AS latest_nook_cause,
    EXISTS (SELECT 1 FROM app_databases db WHERE db.app_id = a.id AND db.state = 'ready') AS has_ready_database
FROM apps a
LEFT JOIN deployments live ON live.id = a.current_deployment_id
LEFT JOIN app_instances inst ON inst.id = (
    SELECT i.id FROM app_instances i WHERE i.deployment_id = a.current_deployment_id
    ORDER BY i.created_at DESC LIMIT 1
)
LEFT JOIN deployments latest ON latest.app_id = a.id AND latest.number = a.next_deployment_number - 1
LEFT JOIN users creator ON creator.id = latest.created_by
WHERE a.workspace_id = @workspace_id AND a.deleted_at IS NULL
  AND a.slug COLLATE natural_order > @after_slug
ORDER BY a.slug COLLATE natural_order
LIMIT @row_limit;

-- name: SetRunAsRootAllowed :one
UPDATE apps SET run_as_root_allowed = @allowed
WHERE id = @id AND deleted_at IS NULL
RETURNING *;

-- name: FailBuilt :one
-- A built deployment that may not be released (its image runs as root).
UPDATE deployments SET status = 'failed', failed_at = now(), failure_reason = @reason
WHERE id = @id AND status = 'built'
RETURNING *;

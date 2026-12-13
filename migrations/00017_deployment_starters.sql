-- +goose Up
-- Every deployment says who started it: a person (created_by), or Nook
-- itself for a release it makes on its own (nook_cause): the app's
-- database was created, moved to another server by a failover, removed,
-- or got a new password. Database deletions remember who asked, so the
-- release that removes DATABASE_URL can name them.
ALTER TABLE deployments ADD COLUMN nook_cause text NOT NULL DEFAULT '';
ALTER TABLE deployments ADD CONSTRAINT deployments_nook_cause_known
    CHECK (nook_cause IN ('', 'database_created', 'database_moved', 'database_removed', 'database_password'));
ALTER TABLE app_databases ADD COLUMN deleted_by uuid REFERENCES users (id) ON DELETE SET NULL;

-- Earlier releases of a changed environment kept no person. The audit
-- entry of the same change was written in the same transaction (the same
-- now()), so it names who did it; without a person there, Nook did it.
UPDATE deployments d
SET created_by = a.actor_user_id
FROM audit_log a
WHERE d.created_by IS NULL AND d.kind = 'config'
  AND a.target_type = 'app' AND a.target_id = d.app_id::text
  AND a.action IN ('env.set', 'env.unset') AND a.created_at = d.created_at
  AND a.actor_user_id IS NOT NULL
  AND EXISTS (SELECT 1 FROM users u WHERE u.id = a.actor_user_id);

UPDATE deployments d
SET nook_cause = CASE a.action WHEN 'env.unset' THEN 'database_removed' ELSE 'database_moved' END
FROM audit_log a
WHERE d.created_by IS NULL AND d.kind = 'config' AND d.nook_cause = ''
  AND a.target_type = 'app' AND a.target_id = d.app_id::text
  AND a.action IN ('env.set', 'env.unset') AND a.created_at = d.created_at
  AND a.actor_user_id IS NULL AND a.metadata->>'managed' = 'true';

-- +goose Down
ALTER TABLE app_databases DROP COLUMN deleted_by;
ALTER TABLE deployments DROP CONSTRAINT deployments_nook_cause_known;
ALTER TABLE deployments DROP COLUMN nook_cause;

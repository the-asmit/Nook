-- name: GetInstanceSettings :one
SELECT * FROM instance_settings WHERE id;

-- name: UpdateInstanceSettings :one
UPDATE instance_settings
SET open_signup = @open_signup, require_two_factor = @require_two_factor, updated_at = now(), updated_by = @updated_by
WHERE id
RETURNING *;

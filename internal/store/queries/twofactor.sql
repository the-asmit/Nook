-- name: GetTwoFactor :one
SELECT * FROM user_two_factor WHERE user_id = @user_id;

-- name: BeginTwoFactor :exec
-- A new secret for setup; replaces an unfinished setup, never an enabled one.
INSERT INTO user_two_factor (user_id, secret, key_version) VALUES (@user_id, @secret, @key_version)
ON CONFLICT (user_id) DO UPDATE SET secret = excluded.secret, key_version = excluded.key_version, created_at = now(), last_used_step = 0
WHERE user_two_factor.enabled_at IS NULL;

-- name: EnableTwoFactor :one
-- The secret must still be the one the code was checked against: a setup
-- started again in another tab replaces it.
UPDATE user_two_factor SET enabled_at = now(), last_used_step = @step
WHERE user_id = @user_id AND enabled_at IS NULL AND secret = @secret
RETURNING *;

-- name: UseTwoFactorStep :execrows
-- Accepts a code's time step once: replaying the same code fails.
UPDATE user_two_factor SET last_used_step = @step
WHERE user_id = @user_id AND enabled_at IS NOT NULL AND last_used_step < @step;

-- name: DeleteTwoFactor :execrows
DELETE FROM user_two_factor WHERE user_id = @user_id;

-- name: DeleteRecoveryCodes :exec
DELETE FROM user_recovery_codes WHERE user_id = @user_id;

-- name: CreateRecoveryCode :exec
INSERT INTO user_recovery_codes (user_id, code_hash) VALUES (@user_id, @code_hash);

-- name: UseRecoveryCode :execrows
UPDATE user_recovery_codes SET used_at = now()
WHERE user_id = @user_id AND code_hash = @code_hash AND used_at IS NULL;

-- name: CountUnusedRecoveryCodes :one
SELECT count(*) FROM user_recovery_codes WHERE user_id = @user_id AND used_at IS NULL;

-- name: ListTwoFactorUsers :many
-- Which of the given users have two-factor on, for the admin's user list.
SELECT user_id FROM user_two_factor WHERE user_id = ANY(@ids::uuid[]) AND enabled_at IS NOT NULL;

-- name: ListTwoFactorNotOnVersion :many
-- TOTP secrets sealed with another master key version (rotation).
SELECT user_id, secret, key_version FROM user_two_factor
WHERE key_version <> @version ORDER BY user_id LIMIT @row_limit;

-- name: ReencryptTwoFactor :execrows
-- Matches the old ciphertext too: a setup started again meanwhile keeps
-- its new secret.
UPDATE user_two_factor SET secret = @new_secret, key_version = @new_version
WHERE user_id = @user_id AND key_version = @old_version AND secret = @old_secret;

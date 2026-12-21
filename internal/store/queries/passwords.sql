-- name: GetPassword :one
SELECT * FROM user_passwords WHERE user_id = @user_id;

-- name: SetPassword :exec
INSERT INTO user_passwords (user_id, hash) VALUES (@user_id, @hash)
ON CONFLICT (user_id) DO UPDATE SET hash = excluded.hash, updated_at = now();

-- name: UpgradePasswordHash :execrows
-- Replaces a hash with a stronger one of the same password, only if the
-- password has not changed meanwhile. updated_at stays: it records changes
-- of the password, which pending second-factor steps compare against.
UPDATE user_passwords SET hash = @new_hash WHERE user_id = @user_id AND hash = @old_hash;

-- name: DeletePassword :execrows
DELETE FROM user_passwords WHERE user_id = @user_id;

-- name: CreateEmailToken :exec
INSERT INTO email_tokens (token_hash, purpose, email, user_id, name, expires_at)
VALUES (@token_hash, @purpose, @email, @user_id, @name, now() + make_interval(secs => @ttl_seconds::float8));

-- name: UseEmailToken :one
-- Consumes a link: it works once, and only before it expires.
UPDATE email_tokens SET used_at = now()
WHERE token_hash = @token_hash AND purpose = @purpose AND used_at IS NULL AND expires_at > now()
RETURNING *;

-- name: PeekEmailToken :one
-- Whether a link is still usable, without consuming it (the page that asks
-- for the new password).
SELECT * FROM email_tokens
WHERE token_hash = @token_hash AND purpose = @purpose AND used_at IS NULL AND expires_at > now();

-- name: InvalidateEmailTokens :exec
-- Earlier links of the same kind stop working once one is used or a newer
-- one is sent.
UPDATE email_tokens SET used_at = now()
WHERE email = @email AND purpose = @purpose AND used_at IS NULL;

-- name: DeleteExpiredEmailTokens :execrows
DELETE FROM email_tokens WHERE expires_at < now() - interval '1 day';

-- name: TouchPassword :exec
-- The password was right: record when it last signed someone in.
UPDATE user_passwords SET last_used_at = now() WHERE user_id = @user_id;

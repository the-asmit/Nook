-- name: CreateIdentity :one
INSERT INTO user_identities (user_id, method, issuer, subject, email, last_used_at)
VALUES (@user_id, @method, @issuer, @subject, @email, now())
RETURNING *;

-- name: TouchIdentity :exec
-- Records a sign-in with the identity and the address the provider reports.
UPDATE user_identities SET email = @email, last_used_at = now()
WHERE issuer = @issuer AND subject = @subject;

-- name: ListUserIdentities :many
SELECT * FROM user_identities WHERE user_id = @user_id ORDER BY created_at;

-- name: DeleteUserIdentity :one
DELETE FROM user_identities WHERE id = @id AND user_id = @user_id
RETURNING *;

-- name: ListIdentityMethodsForUsers :many
-- Every sign-in method of the given users (identities and passwords), for
-- the admin's user list.
SELECT user_id, method FROM user_identities WHERE user_id = ANY(@ids::uuid[])
UNION
SELECT user_id, 'password' FROM user_passwords WHERE user_id = ANY(@ids::uuid[])
ORDER BY 1, 2;

-- +goose Up
-- When the password last signed someone in (shown with the other sign-in
-- methods on the Account page).
ALTER TABLE user_passwords ADD COLUMN last_used_at timestamptz;

-- +goose Down
ALTER TABLE user_passwords DROP COLUMN last_used_at;

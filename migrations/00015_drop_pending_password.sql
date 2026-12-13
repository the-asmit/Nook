-- +goose Up
-- A sign-up's password is chosen on the verification page now; an
-- installation that ran an early version of 00014 still has the column
-- that kept it. Fresh installations never had it.
ALTER TABLE email_tokens DROP COLUMN IF EXISTS password_hash;

-- +goose Down
-- Nothing to restore: no version of Nook reads the column.
SELECT 1;

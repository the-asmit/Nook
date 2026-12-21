-- +goose Up
-- Join tokens made on the control plane's own machine
-- (nook-server join-token), before anybody has signed in: the authority
-- behind them is access to the database's credentials, not an admin's
-- account. A token whose creator was deleted (created_by set to NULL)
-- stays unusable, so the two must not look alike.
ALTER TABLE join_tokens ADD COLUMN operator boolean NOT NULL DEFAULT false;
ALTER TABLE join_tokens ADD CONSTRAINT join_tokens_operator_has_no_creator
    CHECK (NOT operator OR created_by IS NULL);

-- +goose Down
ALTER TABLE join_tokens DROP CONSTRAINT join_tokens_operator_has_no_creator;
ALTER TABLE join_tokens DROP COLUMN operator;

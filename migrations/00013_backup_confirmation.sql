-- A base backup claim is confirmed once the server's agent accepts the
-- command (or answers that the backup already runs). A claim that stays
-- unconfirmed was lost with the leader that sent it, and is sent again.

-- +goose Up
ALTER TABLE app_db_servers ADD COLUMN backup_confirmed_at timestamptz;

-- +goose Down
ALTER TABLE app_db_servers DROP COLUMN backup_confirmed_at;

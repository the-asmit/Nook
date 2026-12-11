-- Images whose default user is root are refused at release unless an
-- instance administrator allowed it for the app (audited as
-- app.allow_root).

-- +goose Up
ALTER TABLE apps ADD COLUMN run_as_root_allowed boolean NOT NULL DEFAULT false;

-- +goose Down
ALTER TABLE apps DROP COLUMN run_as_root_allowed;

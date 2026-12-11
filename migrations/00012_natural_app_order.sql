-- App lists sort like people count: app-2 before app-10. ICU's numeric
-- ordering ("kn"); deterministic, so equal-looking slugs ("app-01" and
-- "app-1") still have a fixed order and keyset pagination stays exact.

-- +goose Up
CREATE COLLATION natural_order (provider = icu, locale = 'und-u-kn-true', deterministic = true);

-- +goose Down
DROP COLLATION natural_order;

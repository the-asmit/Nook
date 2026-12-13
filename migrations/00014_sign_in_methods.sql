-- Sign-in methods: a user may sign in with several identities (the
-- generic OIDC provider, Google, GitHub) and with an email and password,
-- optionally with TOTP two-factor. An identity is still the (issuer,
-- subject) pair a provider vouches for (ADR 0008, 0039); accounts are never
-- linked by email, only explicitly by a signed-in user.
--
-- Secrets are never stored: passwords as argon2id hashes, recovery codes
-- and email links as SHA-256 digests, the TOTP secret sealed with the
-- master key (bound to the user).

-- +goose Up
CREATE TABLE user_identities (
    id           uuid PRIMARY KEY DEFAULT uuidv7(),
    user_id      uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    -- The sign-in method it came from: oidc, google or github.
    method       text NOT NULL,
    issuer       text NOT NULL,
    subject      text NOT NULL,
    -- The address the provider last reported (contact data, never a key).
    email        citext NOT NULL DEFAULT '',
    created_at   timestamptz NOT NULL DEFAULT now(),
    last_used_at timestamptz,
    CONSTRAINT user_identities_key UNIQUE (issuer, subject),
    CONSTRAINT user_identities_method CHECK (method IN ('oidc', 'google', 'github')),
    CONSTRAINT user_identities_issuer_length CHECK (char_length(issuer) BETWEEN 1 AND 2048),
    CONSTRAINT user_identities_subject_length CHECK (char_length(subject) BETWEEN 1 AND 255),
    CONSTRAINT user_identities_email_length CHECK (char_length(email) <= 254)
);
CREATE INDEX user_identities_user_id_idx ON user_identities (user_id);

INSERT INTO user_identities (user_id, method, issuer, subject, email, created_at, last_used_at)
SELECT id, 'oidc', oidc_issuer, oidc_subject, email, created_at, last_login_at FROM users;

ALTER TABLE users
    DROP CONSTRAINT users_oidc_identity_key,
    DROP COLUMN oidc_issuer,
    DROP COLUMN oidc_subject;

CREATE TABLE user_passwords (
    user_id    uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    -- PHC string: $argon2id$v=19$m=...,t=...,p=...$salt$hash
    hash       text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT user_passwords_hash_format CHECK (hash LIKE '$argon2id$%' AND char_length(hash) <= 256)
);

-- TOTP two-factor. A row with enabled_at NULL is a setup in progress (its
-- secret was shown, no code confirmed yet).
CREATE TABLE user_two_factor (
    user_id        uuid PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
    secret         bytea NOT NULL,
    key_version    integer NOT NULL,
    created_at     timestamptz NOT NULL DEFAULT now(),
    enabled_at     timestamptz,
    -- The last 30-second step a code was accepted for: a code works once.
    last_used_step bigint NOT NULL DEFAULT 0
);

CREATE TABLE user_recovery_codes (
    id         uuid PRIMARY KEY DEFAULT uuidv7(),
    user_id    uuid NOT NULL REFERENCES users (id) ON DELETE CASCADE,
    code_hash  bytea NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    used_at    timestamptz,
    CONSTRAINT user_recovery_codes_hash_key UNIQUE (code_hash),
    CONSTRAINT user_recovery_codes_hash_length CHECK (octet_length(code_hash) = 32)
);
CREATE INDEX user_recovery_codes_user_id_idx ON user_recovery_codes (user_id);

-- Single-use links sent by email: verifying a new account's address (24 h)
-- and resetting a password (30 min). The password of a new account is
-- chosen only on the verification page, once the address is proven, so a
-- stranger who signs up with someone's address cannot set their password.
CREATE TABLE email_tokens (
    token_hash    bytea PRIMARY KEY,
    purpose       text NOT NULL,
    email         citext NOT NULL,
    user_id       uuid REFERENCES users (id) ON DELETE CASCADE,
    name          text NOT NULL DEFAULT '',
    created_at    timestamptz NOT NULL DEFAULT now(),
    expires_at    timestamptz NOT NULL,
    used_at       timestamptz,
    CONSTRAINT email_tokens_hash_length CHECK (octet_length(token_hash) = 32),
    CONSTRAINT email_tokens_purpose CHECK (purpose IN ('verify', 'reset')),
    CONSTRAINT email_tokens_email_format CHECK (char_length(email) BETWEEN 3 AND 254 AND email LIKE '%_@_%'),
    CONSTRAINT email_tokens_name_length CHECK (char_length(name) <= 200),
    CONSTRAINT email_tokens_expiry CHECK (expires_at > created_at),
    CONSTRAINT email_tokens_reset_user CHECK (purpose <> 'reset' OR user_id IS NOT NULL)
);
CREATE INDEX email_tokens_email_idx ON email_tokens (email, purpose);
CREATE INDEX email_tokens_expires_at_idx ON email_tokens (expires_at);

-- Installation-wide settings instance admins change at run time (one row).
CREATE TABLE instance_settings (
    id                 boolean PRIMARY KEY DEFAULT true,
    -- Anyone with a verified email may create an account, not only invited
    -- people and allowed domains.
    open_signup        boolean NOT NULL DEFAULT false,
    -- Password accounts must use two-factor (set up at the next sign-in).
    require_two_factor boolean NOT NULL DEFAULT false,
    updated_at         timestamptz NOT NULL DEFAULT now(),
    updated_by         uuid REFERENCES users (id) ON DELETE SET NULL,
    CONSTRAINT instance_settings_single_row CHECK (id)
);
INSERT INTO instance_settings DEFAULT VALUES;

ALTER TABLE sessions
    -- How the session's sign-in happened: oidc, google, github or password.
    ADD COLUMN method text NOT NULL DEFAULT '',
    -- A password sign-in while two-factor is required but not set up: the
    -- session may only set it up (and sign out).
    ADD COLUMN two_factor_setup boolean NOT NULL DEFAULT false;

-- +goose Down
ALTER TABLE sessions DROP COLUMN two_factor_setup, DROP COLUMN method;
DROP TABLE instance_settings;
DROP TABLE email_tokens;
DROP TABLE user_recovery_codes;
DROP TABLE user_two_factor;
DROP TABLE user_passwords;
-- Each user gets back one identity: the oldest; password-only users get a
-- placeholder that no provider can ever assert.
ALTER TABLE users ADD COLUMN oidc_issuer text, ADD COLUMN oidc_subject text;
UPDATE users u SET oidc_issuer = i.issuer, oidc_subject = i.subject
FROM (SELECT DISTINCT ON (user_id) user_id, issuer, subject FROM user_identities ORDER BY user_id, created_at) i
WHERE i.user_id = u.id;
UPDATE users SET oidc_issuer = 'nook:password', oidc_subject = id::text WHERE oidc_issuer IS NULL;
ALTER TABLE users
    ALTER COLUMN oidc_issuer SET NOT NULL,
    ALTER COLUMN oidc_subject SET NOT NULL,
    ADD CONSTRAINT users_oidc_identity_key UNIQUE (oidc_issuer, oidc_subject);
DROP TABLE user_identities;

---
title: Sign-in setup
seoTitle: "Set up sign-in with Google, GitHub or OIDC"
description: Turn on email and password, Google, GitHub or any OpenID Connect provider, with the exact callback addresses each one needs.
---

People sign in to the dashboard, and visitors sign in to apps, with the methods listed in `NOOK_AUTH_METHODS`:
any of `password`, `google`, `github` and `oidc`, separated by commas. The sign-in pages show only those.

```ini
NOOK_AUTH_METHODS=password,google
```

Each provider needs two callback addresses: one on the dashboard for people using Nook, and one on the apps
domain's auth host for visitors to apps. Register both.

## Email and password

`password` needs an SMTP server, because an account is created only once its address is confirmed by email:

```ini
NOOK_SMTP_HOST=smtp.internal
NOOK_SMTP_PORT=587
NOOK_SMTP_USERNAME=nook
NOOK_SMTP_PASSWORD_FILE=/run/secrets/smtp-password
NOOK_SMTP_FROM=Nook <nook@your-company.example>
```

- Passwords are hashed with Argon2id, and common passwords are refused.
- Confirmation links last 24 hours and reset links 30 minutes; each works once.
- Wrong passwords slow down further attempts for that account and that client instead of locking anyone out, and
  no answer reveals whether an address has an account.
- Anyone can add two-factor codes (TOTP) with recovery codes on their Account page. Instance admins can require
  two-factor for everyone who signs in with a password, under Admin, Settings.

Emails are queued and sent in the background, so a slow mail server never slows down a sign-in.

## Google

In the Google Cloud console, create an OAuth client of type "Web application" with these redirect URIs:

```text
https://{{dashboard}}/auth/callback/google
https://auth.{{apps}}/callback/google
```

```ini
NOOK_AUTH_METHODS=google
NOOK_GOOGLE_CLIENT_ID=1234567890-abc.apps.googleusercontent.com
NOOK_GOOGLE_CLIENT_SECRET_FILE=/run/secrets/google-secret
```

## GitHub

Create a GitHub App (Settings, Developer settings, GitHub Apps) with these callback URLs and the account permission
"Email addresses: read-only":

```text
https://{{dashboard}}/auth/callback/github
https://auth.{{apps}}/callback/github
```

```ini
NOOK_AUTH_METHODS=github
NOOK_GITHUB_CLIENT_ID=Iv23liExample
NOOK_GITHUB_CLIENT_SECRET_FILE=/run/secrets/github-secret
```

Nook uses the account's verified primary address. A GitHub OAuth app also works, but allows only one callback host,
so visitors to apps could not sign in with it. For GitHub Enterprise Server, set `NOOK_GITHUB_URL` and
`NOOK_GITHUB_API_URL` to its addresses.

## OpenID Connect

Any OpenID Connect provider works: Okta, Microsoft Entra ID, Keycloak, Authentik and others. Register Nook as a
web client with the authorization code flow and these redirect URIs:

```text
https://{{dashboard}}/auth/callback
https://auth.{{apps}}/callback
```

```ini
NOOK_AUTH_METHODS=oidc
NOOK_OIDC_ISSUER_URL=https://login.your-company.example
NOOK_OIDC_CLIENT_ID=nook
NOOK_OIDC_CLIENT_SECRET_FILE=/run/secrets/oidc-secret
NOOK_OIDC_PROVIDER_NAME=Acme SSO
```

The provider name labels the button ("Continue with Acme SSO"). Nook uses PKCE, checks the ID token's signature,
issuer, audience, expiry and nonce, and accepts only verified email addresses. If the provider is down, people who
are already signed in carry on; only new sign-ins wait.

## Who may sign in

A sign-in method proves who someone is; these settings decide who may have an account:

- `NOOK_ALLOWED_EMAIL_DOMAINS`: people whose address is in one of these domains (exact match) may sign up.
- `NOOK_BOOTSTRAP_ADMIN_EMAILS`: these addresses may always sign in, and become instance admins.
- An open [invitation](/docs/concepts/workspaces/#invitations) to a workspace lets that one address in.
- Instance admins can turn on open sign-up for everyone, under Admin, Settings.

Anyone else sees a "not invited" page, and nothing is created for them. Visitors to apps are different: a
[grant](/docs/concepts/access/#grants) by email lets someone open one app without any of the above, signing in with
a provider (email and password works only for people with a Nook account).

## Several methods per person

Someone can sign in with more than one method, for example a password and Google. Methods are linked only by that
person, from their Account page, shortly after signing in; Nook never joins accounts just because the email
addresses match. The last remaining method cannot be removed.

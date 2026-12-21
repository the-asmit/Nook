---
title: Access modes
seoTitle: "Put internal tools behind sign-in: access modes"
description: "Deploy internal tools behind sign-in and choose who can open each one: the whole workspace, only its admins, or people you add by email."
---

Every app is behind sign-in at the gateway. Before a request reaches the app, the gateway checks who the visitor is
and whether this app lets them in. Workspace admins and owners decide that; members can see it.

## The three modes

| Mode           | Who can open the app                                                     |
| -------------- | ------------------------------------------------------------------------ |
| **Workspace**  | Every member of the workspace, and anyone granted by email. The default. |
| **Restricted** | Only the workspace's admins and owners, and anyone granted by email.     |
| **Public**     | Anyone, without signing in. Only if the installation allows it.          |

```sh
nook access set invoice-review --mode restricted
nook access show invoice-review
```

Public mode needs `NOOK_ALLOW_PUBLIC_APPS=true` on the control plane. Without it, an app set to public is treated as
workspace mode, so turning the setting off closes every public app at once.

## Grants

A grant lets one email address open the app, whatever the mode. The person does not need to be a member, or to have
a Nook account beforehand: they sign in with any method the installation offers, and their verified address is
compared with the grant.

```sh
nook access grant invoice-review kim@auditors.example
nook access revoke invoice-review kim@auditors.example
```

An app can have up to 1000 grants. Members are matched by the address of their account.

## How long a change takes

Each gateway remembers an access decision for 30 seconds (`NOOK_GATEWAY_ACCESS_CACHE_TTL`), so a revoked grant or a
stricter mode takes effect within that time.

## Signing in to an app

Visitors sign in on the apps domain's auth host, `auth.{{apps}}`, with the installation's sign-in methods. The auth
host then hands the app's own host a one-minute, single-use code, which the gateway exchanges for a session that is
valid on that host only. A session for one app never works on another, and the app never sees the session cookie.

A signed-in visitor without access sees a "No access" page naming the address they used, so they know which one to
ask for. Visitor sessions end after 12 hours without use and after 7 days in any case.

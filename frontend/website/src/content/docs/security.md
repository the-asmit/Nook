---
title: Security model
seoTitle: "Security model: how Nook isolates internal tools"
description: What Nook trusts, what it does not, and how it keeps teams, secrets, builds and apps apart. Including the limits you should know about.
---

Nook runs code that your colleagues wrote and serves it to people you choose. Its design starts from three
assumptions: app code and Dockerfiles may be hostile, the internet in front of the gateway certainly is, and a team
must never see another team's apps. This page describes how each part holds up, and where the limits are.

## Who is trusted

| Part                  | Trusted with                                                                                  |
| --------------------- | --------------------------------------------------------------------------------------------- |
| Control plane         | Everything: the database, the master key, the CA                                              |
| Gateway               | Routing and visitor sessions. It holds no database credentials and no provider secrets        |
| Worker nodes          | Running what they are told. Each has its own revocable certificate and can be removed at once |
| App code, Dockerfiles | Nothing. Built and run in locked-down containers                                              |
| Visitors              | Nothing until signed in, then only the apps their address may open                            |

## Encryption in transit

Outside development every connection uses TLS, and the control plane refuses to start otherwise: browsers to the
dashboard and gateway, the control plane to Postgres, Redis, storage, the registry and identity providers, and agents
to the control plane (TLS 1.3 with mutual authentication).

The one exception is the last hop, from the gateway to an app's container on its node: plain HTTP on the private
network. It is guarded twice. Each node's firewall admits connections to app ports only from the gateways'
addresses (`NOOK_AGENT_GATEWAY_ADDRS`), and an agent refuses to publish apps on a public address unless told to.

## People and sessions

- Sessions are random 256-bit values kept on the server; the browser holds only an `HttpOnly`, `Secure`,
  `SameSite=Lax` cookie bound to the host. They end after 24 hours without use and after 7 days in any case.
- Every state-changing request from the dashboard needs a matching origin and a CSRF token.
- API tokens and the CLI's device sign-in tokens are shown once and stored only as SHA-256 hashes; disabling a user
  revokes all of them along with their sessions.
- The dashboard runs under a strict Content Security Policy: only its own origin, no inline scripts or styles, and
  Trusted Types.
- [Sign-in](/docs/sign-in/) never links accounts by email, accepts only verified addresses, and answers password
  attempts with growing delays rather than lockouts.

## Teams stay apart

Every query for a workspace's apps, deployments, variables and databases goes through the caller's membership, in
the database query itself. A non-member gets "not found" for anything in another workspace, never "forbidden", so
not even the existence of an app leaks. Members lacking a role get a clear refusal.

## Secrets

Environment variables are encrypted with AES-256-GCM under a versioned master key, each value bound to its app and
name so it cannot be moved to another. Plaintext exists only in the message that starts a container. Secret values
are never returned by the API, never logged and never written to the audit log. The master key can be rotated: add a
new key version to the keyring file, restart the control plane with it, then re-encrypt every stored value with
the newest key (`rotate-key` reads the same configuration as the server):

```sh
nook-server secrets add-key --path /etc/nook/secrets.key
nook-server secrets rotate-key
```

Database passwords and backups are protected by the same key. Keep a copy of the key file somewhere safe: it is the
one thing Nook cannot recover without.

## Builds

Source archives are checked against the size and checksum announced before upload and unpacked with protection
against hostile paths and links. Each build runs rootless BuildKit in a fresh container with no capabilities, a
custom seccomp profile, memory, CPU, time and log limits, and a network that cannot reach cloud metadata, private
addresses or the node. Its registry token can push only to that app's repository and expires.

## Running apps

- Images must run as a non-root user; Nook refuses to release one that does not, unless an instance admin allows
  that one app.
- Every capability is dropped, privileges cannot be gained, and there are no host mounts and no Docker socket.
- Each app has its own network, and outgoing traffic to metadata services, private ranges and the node is blocked.
- Images are always pulled and run by digest, never by a tag that could change.
- The gateway removes `X-Nook-` headers and Nook's cookies from every request, so an app can trust the
  `X-Nook-Email` it receives and never sees a session.

## Records

Security-relevant changes are written to an append-only audit log in the same transaction as the change. It holds
who did what, from where and when, without secret values. Workspace admins and owners read their workspace's entries
in the dashboard (Admin, Audit log); instance administrators read the whole installation's, with the address each
action came from. See [the audit log](/docs/concepts/workspaces/#the-audit-log).

## Limits to know about

- **Apps share their node's kernel.** Containers are hardened, but they are not virtual machines. Run code you would
  let a colleague run on a shared server, and use separate nodes or installations for stronger separation.
- **The agent controls Docker**, which amounts to root on its node. Run agents on servers dedicated to Nook.
- **Public apps** (when allowed) are open to the whole internet; they get per-IP and per-app rate limits, not a web
  application firewall.

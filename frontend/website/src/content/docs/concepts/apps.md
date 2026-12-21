---
title: Apps
seoTitle: "Apps: nook.toml, limits and app containers"
description: An app is a container built from your Dockerfile, served at its own address. What nook.toml sets, what the app receives, and how it runs.
---

An app is one service: a folder with a Dockerfile, built into an image and run as a container on one of the
installation's nodes. It lives at `https://<app>--<workspace>.{{apps}}`, behind sign-in.

## nook.toml

`nook.toml` sits in the project folder. `nook init` writes it; `nook deploy` reads it and applies any changes to the
app's settings before building.

| Key                 | Required | What it sets                                                                                 |
| ------------------- | -------- | -------------------------------------------------------------------------------------------- |
| `app`               | yes      | The name in the address: 1 to 40 lower-case letters, digits and inner hyphens, never `--`    |
| `port`              | yes      | The port the app listens on inside its container                                             |
| `health_check_path` | yes      | A path that answers 2xx when the app is ready, such as `/healthz`                            |
| `memory_mb`         | yes      | The memory limit, which is also what the app reserves on its node (up to 4096 MB by default) |
| `cpu_millicores`    | yes      | The CPU limit: 1000 is one CPU (up to 4000 by default)                                       |
| `startup_timeout`   | no       | Seconds a new version may take to pass its health check (default 60)                         |
| `sleep_after`       | no       | How long without requests before the app sleeps, such as `30m`, or `never` (default 15m)     |
| `read_only_rootfs`  | no       | Runs the container with a read-only file system; only `/tmp` is writable                     |
| `workspace`         | no       | Pins the workspace the app belongs to                                                        |

The upper limits are the installation's (`NOOK_APP_MAX_MEMORY_MB`, `NOOK_APP_MAX_CPU_MILLICORES`,
`NOOK_APP_MAX_STARTUP_TIMEOUT`). The whole host name, `<app>--<workspace>`, must fit in 63 characters.

## What the app receives

- **Its port** in `PORT`, its name in `NOOK_APP` and the deployment number in `NOOK_DEPLOYMENT`. These and every
  other `NOOK_` name are reserved.
- **Your variables and secrets**, set with `nook env set` or on the app's Environment page.
- **The visitor** in request headers: `X-Nook-Email`, the verified address they signed in with, and
  `X-Nook-Name` when their sign-in method gives a name. The gateway removes any `X-Nook-` headers a client sends, so the app can trust them. Apps in public
  mode have visitors who did not sign in, and get no email.
- **The original request** in `X-Forwarded-For`, `X-Forwarded-Proto` and `X-Forwarded-Host`. WebSockets and
  server-sent events pass through.
- **`DATABASE_URL`**, once the app has a [database](/docs/concepts/databases/).

## How it runs

Each app gets its own network, with no traffic to other apps' containers. The container runs as a non-root user with
every Linux capability dropped and no way to gain privileges; it has no host directories and no Docker socket, and
its port is published only on the node's private address, reachable only from the gateways. Outgoing traffic to
cloud metadata services, private networks and the node itself is blocked.

The image must name a non-root `USER`: Nook refuses to release an image that runs as root (see
[Troubleshooting](/docs/troubleshooting/#the-image-runs-as-root)).

Apps are stateless: a container may be stopped when the app sleeps, started on another node, or briefly run twice
during a release. Keep anything that must last in a database or in object storage, never in the container's files.

## States

| State    | Meaning                                                                                    |
| -------- | ------------------------------------------------------------------------------------------ |
| Running  | A healthy instance serves requests                                                         |
| Sleeping | No requests for `sleep_after`; the next request [wakes it](/docs/concepts/sleep-and-wake/) |
| Stopped  | Stopped by someone with `nook apps stop`; it stays stopped until started                   |
| Crashed  | It exited five times within ten minutes, and the agent stopped restarting it               |

An app that exits is restarted by its node's agent after a growing delay, from one second up to five minutes. A
crashed app starts again with `nook apps start` or a new deployment; `nook apps info` shows its last error and
`nook logs` its output.

A stopped app keeps new deployments built but not released until it is started again.

## Deleting an app

Deleting an app (workspace admins and owners) removes its containers, its images, its source archives and its
history. Its database, if it has one, is dropped with it.

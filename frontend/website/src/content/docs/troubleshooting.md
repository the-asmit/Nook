---
title: Troubleshooting
seoTitle: "Troubleshooting deploys, nodes and sign-in"
description: The messages Nook shows when a deploy, a node or a visit goes wrong, what each one means, and how to fix it.
---

Messages are quoted as Nook prints them. For a deployment, `nook deployments list <app>` shows the reason and
`nook build-logs <app>` the full build output; for a running app, `nook apps info <app>` shows its last error and
`nook logs <app>` what it printed.

## The image runs as root

```text
the image runs as root: add a non-root USER to the Dockerfile and deploy again
```

The build worked, but the image would run as root (no `USER`, `USER root` or UID 0), so Nook did not release it. The
live version, if any, keeps serving. Add a user at the end of the Dockerfile and make sure the app can write what it
needs, for example under `/tmp`:

```dockerfile title="Dockerfile"
RUN adduser -D -u 10001 app      # Alpine; on Debian or Ubuntu: useradd --uid 10001 app
USER 10001
```

Many base images already have one: `USER node` in the official Node.js images, `USER 65532` in distroless `nonroot`
images. If an app truly needs root, an instance admin can allow it for that one app on its Settings page.

## The new version did not become healthy

```text
the new version did not become healthy: the health check GET /healthz did not answer 2xx within 1m0s (...)
```

The container started, but its health check path never answered with a 2xx status in time. The part in brackets
says what happened last. Check that:

- the app listens on the `port` from `nook.toml` (also in `PORT`), on all interfaces (`0.0.0.0`), not only on
  `localhost`;
- `health_check_path` exists and answers 2xx without signing in or reaching other services;
- the app starts in time; raise `startup_timeout` in `nook.toml` if it needs longer.

If the message says `the app exited with code 1`, the app stopped by itself: `nook build-logs <app>` ends with its
last output lines.

## Insufficient capacity

```text
insufficient capacity: no ready node has enough unreserved memory and CPU for this app
```

No node has room for the app's `memory_mb` and `cpu_millicores`, even after idle apps were put to sleep. Lower the
app's limits, stop apps nobody needs, or [add a node](/docs/installation/#add-worker-nodes). `nook node list` shows
each node's state and resources.

## No build capacity

```text
no build capacity: no node could build this deployment within 30m0s
```

No ready node had a free build slot. Check that at least one node is `ready` in `nook node list` and builds there
(`NOOK_AGENT_BUILD_SLOTS` is not 0). A workspace also runs at most two builds at once by default.

## Builds fail with a user namespace error

```text
rootless BuildKit cannot create a user namespace here (...)
```

Builds run as an unprivileged user and need the kernel's user namespaces. On Ubuntu 23.10 and later they are
restricted by default; allow them on the node and restart the agent:

```sh
echo 'kernel.apparmor_restrict_unprivileged_userns=0' | sudo tee /etc/sysctl.d/60-nook-userns.conf
sudo sysctl --system
```

Elsewhere, make sure `user.max_user_namespaces` is greater than 0. The agent checks this when it starts and says so in
its log.

## The source archive is too large

```text
the source archive must be between 1 byte and 209715200 bytes
```

The packed folder is over 200 MiB. List build output, dependencies and data in `.dockerignore` or `.nookignore` so
they stay out of the upload; the Dockerfile installs dependencies itself.

## Quota and name errors

```text
this workspace may have at most 20 apps
the app's host name leave-tracker--team must be at most 63 characters; choose a shorter slug
```

The first is the workspace's [quota](/docs/concepts/workspaces/#quotas); an instance admin can raise it with
`nook admin quota set`. The second comes from DNS: an app's name and its workspace's together must fit in one label.

## What visitors see

| Page              | Why                                                           | What to do                                                        |
| ----------------- | ------------------------------------------------------------- | ----------------------------------------------------------------- |
| Waking up         | The app was asleep and takes longer than 30 seconds to start  | Nothing; the page reloads by itself. Check the app's startup time |
| No access         | The visitor signed in with an address the app does not let in | Grant that address, or sign in with the right one                 |
| App unavailable   | The app is stopped, has crashed or has never been deployed    | `nook apps info <app>`, then `nook apps start <app>` or deploy    |
| App unreachable   | The app did not answer the gateway                            | `nook logs <app>`; check that it is not overloaded or stuck       |
| App not found     | No app has this address                                       | Check the app and workspace names in the address                  |
| Too many requests | A client or the app went over the gateway's rate limits       | Wait a moment; raise `NOOK_GATEWAY_RATE_PER_*` if this is normal  |

Someone who cannot sign in to the dashboard at all, and sees "not invited", is outside the
[allowed domains](/docs/sign-in/#who-may-sign-in) and has no invitation yet.

## A node stays suspect or dead

The control plane has not had a heartbeat from the agent. On the node, check that `nook-agent run` is running and
its log: it must reach the control plane's gRPC port (`:9443` by default). A node that was removed has to join again
as a new node, with a new token and an empty state directory.

## Certificate expired

```text
node certificate expired on 2026-12-18 07:38 UTC; re-join with: nook-agent join --server ... --token <join token> --ca-hash ... --state-dir ...
```

The node was off for longer than its certificate's lifetime (seven days by default), so the control plane refuses
it, and the dashboard's Nodes page shows it as **Certificate expired**. Create a join token, run the join command it
prints on the node with the agent's state directory, then start the agent again; the node joins again as itself and
keeps its apps and database server. See
[when a node's certificate expires](/docs/concepts/failover/#when-a-nodes-certificate-expires).

## The control plane is not ready

`/readyz` on `nook-server` answers 503 while Postgres or Redis cannot be reached; the response and the log name the
one that failed. At startup the server waits up to 30 seconds (`NOOK_STARTUP_TIMEOUT`) for them and exits with the
reason if they do not come up. Outside development it also refuses connections without TLS: set up TLS, or for
services on internal addresses only, `NOOK_ALLOW_PLAINTEXT_INTERNAL=true`.

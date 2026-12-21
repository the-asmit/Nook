---
title: Sleep and wake
seoTitle: "Sleep and wake: idle apps free their memory"
description: Apps nobody is using stop and free their memory; the next request starts them again. How it decides, and what visitors see.
---

Most internal tools sit idle most of the day. Nook puts an app to sleep when it has had no requests for a while,
which frees the memory and CPU it reserved on its node, and wakes it on the next request. More apps fit on the same
servers, and nobody has to remember to turn anything off.

## When an app sleeps

Each app sleeps after its `sleep_after` without requests: 15 minutes unless `nook.toml` says otherwise.

```toml title="nook.toml"
sleep_after = "1h"      # or "never" for an app that must always answer at once
```

The installation bounds the choice (`NOOK_APP_MIN_SLEEP_AFTER`, one minute, and `NOOK_APP_MAX_SLEEP_AFTER`, 24
hours); `never` is always allowed. Gateways record when each app last served a request, and the control plane checks
every ten seconds which apps have been idle long enough.

A sleeping app's container is stopped but kept on its node, so waking it there is a plain container start, not a new
image pull.

## Waking up

The first request to a sleeping app wakes it:

1. The gateway holds the request (and any others that arrive) instead of failing it.
2. The control plane starts the app, on the same node when it still has room, otherwise wherever it fits.
3. Once the app passes its health check, the held requests go through.

However many requests and gateways arrive at once, the app starts exactly once. A request waits up to 30 seconds
(`NOOK_GATEWAY_WAKE_TIMEOUT`); if the app is not ready by then, the answer is a "Waking up" page that reloads by
itself (a 503 with `Retry-After`, which scripts can follow). Each gateway holds at most 200 requests per waking app.

How long a wake takes depends mostly on how quickly the app itself starts and passes its health check.
`nook apps wake <app>` wakes an app ahead of time, for example before a demo.

## When a node is full

If a new app or a waking one does not fit anywhere, Nook puts the least recently used apps on one node to sleep to
make room: only apps that can sleep and have been idle for at least a minute, never an app with
`sleep_after = "never"`. Each of these evictions is recorded in the audit log (`app.evict`).

## What sleeping means for an app

An app may stop at any time it is idle and start again later, possibly on another node. Keep state in a
[database](/docs/concepts/databases/) or in object storage; the container's own files are not kept across moves.
Background jobs that must run on a schedule belong in an app with `sleep_after = "never"`.

---
title: FAQ
seoTitle: "FAQ: self-hosting your internal tools"
description: Short answers about what Nook is for, what it needs, how it compares with Kubernetes and Heroku, and what it does not do.
---

## What is Nook for?

Internal tools: the dashboards, admin pages, bots and small services a team writes for itself. Nook builds them from
a Dockerfile, runs them on your own servers and puts each one behind your company's sign-in, so nobody has to set
up hosting, certificates or a login page for a tool used by twelve people.

## Is it a hosted service?

No. You install Nook on servers you control, and your code, data and secrets stay there. There is no hosted
version.

## What can I deploy?

Anything that builds from a Dockerfile, runs as a non-root user and answers HTTP on one port: Go, Node.js, Python,
Ruby, Java, a static site behind a small web server. WebSockets and server-sent events work. An app that needs to
keep data uses an [app database](/docs/concepts/databases/) or object storage, since its container can be moved or
restarted.

## Do my apps need their own login?

No. The gateway signs visitors in before a request reaches the app, and passes the verified address in the
`X-Nook-Email` header. The app can use it to show who is signed in, or ignore it.

## Can people outside the company use an app?

Yes, one app at a time: grant their email address with `nook access grant`. They sign in with a provider such as
Google and see only that app. Apps open to everyone without sign-in are possible only if the installation turns them
on (`NOOK_ALLOW_PUBLIC_APPS`).

## Why did my app take a moment to load?

It was probably asleep: apps with no requests for 15 minutes stop to free memory, and the next request starts them
again. Set `sleep_after = "never"` in `nook.toml` for an app that must always answer at once. See
[Sleep and wake](/docs/concepts/sleep-and-wake/).

## What happens when a server fails?

After 30 seconds without a heartbeat, its apps are started on other nodes, each passing its health check before it
serves. Apps run as a single instance, so there is a short gap, not zero downtime. The app database server is
restored on another node from its continuous backups. See [Nodes and failover](/docs/concepts/failover/).

## Does it replace Kubernetes?

For internal tools on a few servers, it can: Nook does scheduling, rollouts, health checks, failover and access
control with much less to learn and run. It does not try to be a general platform: there are no replicas,
autoscaling, custom networking or service meshes.

## Is it a self-hosted alternative to Heroku?

For internal tools, yes: you deploy with one command and get an address, logs, rollback and a PostgreSQL database, on
your own servers and behind sign-in. It builds from a Dockerfile rather than with buildpacks, runs one instance of each
app and has no add-ons. [Nook and Heroku](/docs/heroku-alternative/) goes through the differences.

## Which databases are supported?

PostgreSQL, one database per app on a server Nook runs for you. Apps can also use a service on the internet with
credentials in their secrets. They cannot reach addresses on your private network: the nodes' firewall blocks them,
so one app's code cannot probe the rest of your infrastructure.

## Is there a dashboard, or only the CLI?

Both. The dashboard has everything people use day to day: apps, deployments with live build logs and rollback,
logs, environment, access, databases, members and the admin pages. The CLI covers the same and is what scripts and
CI use, with an API token from `nook token create`.

## What is Nook's license?

The [PolyForm Shield License 1.0.0]({{license}}). You may use Nook for free, run it for your own organization and
change it. If you pass it on, include the license and its `Required Notice:` line. You may not sell Nook, or use it
to offer a product or service that competes with Nook.

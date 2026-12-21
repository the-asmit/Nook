---
title: Nook and Heroku
seoTitle: "A self-hosted Heroku alternative for internal tools"
description: What stays the same, what changes and what is missing when you move a team's internal tools from Heroku to Nook on your own servers.
---

Heroku made one thing normal: run a command in a folder, get a running app. Nook does the same for a team's internal
tools, on servers you own, with one difference that shapes the rest: every app is behind sign-in from its first
deploy. This page is for deciding whether that fits what you run.

## Side by side

| What you need     | On Heroku                                     | On Nook                                                                                     |
| ----------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Servers           | Run by Heroku                                 | Yours: one Linux server with Docker, or several                                             |
| Deploying         | Git push, or a container image                | `nook deploy` from the project folder or from CI                                            |
| Building          | Buildpacks, or a Dockerfile                   | A Dockerfile                                                                                |
| Who can open it   | By default anyone; the app adds its own login | Signed-in people you allow; [public](/docs/concepts/access/) only where an admin permits it |
| Several instances | More dynos of the same app                    | One instance per app                                                                        |
| Database          | Heroku Postgres and other add-ons             | [PostgreSQL](/docs/concepts/databases/), backed up to your storage                          |
| Settings          | Config vars                                   | [Variables and secrets](/docs/concepts/deployments/#environment-changes), encrypted         |
| Going back        | Rollback to an earlier release                | [Rollback](/docs/concepts/deployments/#rolling-back) to an earlier image and settings       |
| Cost              | Plans for dynos and add-ons                   | Your servers; the [license]({{license}}) is free for your own organization                  |

## When Nook fits

- The apps are internal: dashboards, admin pages, bots with a web page, small services a team wrote for itself.
- You want the code, the data and the secrets on machines you control.
- You do not want to write a login for each tool. The gateway signs people in and passes their verified address to the
  app in `X-Nook-Email`.
- Most of the tools are idle most of the day. They [sleep](/docs/concepts/sleep-and-wake/) and give their memory back, so
  one server holds many of them.

## When it does not

- **A public product.** Each app runs as a single instance: no replicas and no autoscaling. When a server fails, its
  apps start on another one after a short gap.
- **Buildpacks or Git push.** Nook needs a Dockerfile, and does not host Git repositories.
- **Worker processes and scheduled jobs.** An app is one container that answers HTTP. There is no separate worker type
  and no scheduler.
- **Add-ons.** PostgreSQL is the only service Nook runs for apps. Anything else is a service on the internet that the
  app reaches with its own credentials.
- **No servers to look after.** Someone has to run the machines, their updates and the backups' storage. That work is
  what a hosted platform charges for.
- **Open source as a requirement.** Nook's source is available under the [PolyForm Shield License]({{license}}), which
  does not allow competing products, so it is not an open source license.

## Moving an app

1. Write a Dockerfile that runs the app as a non-root user. If the app has a `Procfile`, its `web` line is the command
   to run.
2. Keep reading the port from `PORT`: Nook sets it too.
3. Run `nook init` and check the port, the health check path and the memory in `nook.toml`. See
   [Apps](/docs/concepts/apps/) for every key.
4. Create the app with `nook apps create`, then add the config vars with `nook env set`, using `--secret` for passwords
   and keys. The first deploy starts with them.
5. If the app has a database, run `nook db create`. The app gets `DATABASE_URL`, the name Heroku uses too. Only the app
   can connect to its database, so load your export from inside the app, for example in a one-off migration it runs at
   startup.
6. Run `nook deploy` and open the address it prints.

The [quickstart](/docs/quickstart/) goes through a first deploy step by step. To try it, [install Nook](/install/) on
one server; it does not have to be the one you end up using.

<p class="text-sm text-muted">
  Heroku is a trademark of Salesforce, Inc. Nook is not affiliated with Heroku or Salesforce.
</p>

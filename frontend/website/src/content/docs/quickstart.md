---
title: Quickstart
seoTitle: "Quickstart: deploy an internal tool with Docker"
description: Sign in from the CLI, deploy a folder with a Dockerfile, open it at its own address, then change it, share it and roll it back.
---

This takes an installation with at least one ready node (see [Installation](/docs/installation/)) and the `nook`
CLI on your machine. On macOS or Linux:

```sh
{{install}} -s -- --cli
```

On Windows, download the `windows` zip (amd64 or arm64) from [the latest release]({{releases}}) and put `nook.exe` in a
folder on your `PATH`.

The example is a small Node.js app called `leave-tracker`; any language works, as long as there
is a Dockerfile.

## 1. Sign in

```sh
nook login https://{{dashboard}}
```

The CLI shows a code and opens your browser; approve it there (signing in again if your last
sign-in is more than 10 minutes old) and the CLI saves an API token
for this device. `nook whoami` shows who you are and `nook logout` revokes the token.

Everyone has a personal workspace. To work with your team, create a workspace and make it the default:

```sh
nook workspace create team --name "Team"
nook workspace use team
```

## 2. Prepare the project

Nook builds the Dockerfile in your project folder. The image must run as a non-root user and listen on one port:

```dockerfile title="Dockerfile"
FROM node:24-alpine
WORKDIR /app
COPY . .
RUN npm ci --omit=dev
USER node
CMD ["node", "server.js"]
```

`nook init` writes `nook.toml` next to it, with the app's name taken from the folder. Adjust it to match the app:

```toml title="nook.toml"
app = "leave-tracker"
port = 8080
health_check_path = "/healthz"
memory_mb = 128
cpu_millicores = 250
```

The health check path must answer with a 2xx status once the app is ready: a new version replaces the old one only
after it does. Files in `.dockerignore` and `.nookignore` are left out of the upload.

## 3. Deploy

```sh
nook deploy
```

The CLI packs the folder, uploads it straight to storage, then follows the build and the release. On the first
deploy it creates the app from `nook.toml`. It ends with the address:

```text
Deployment #1 of leave-tracker is live.
URL:   https://leave-tracker--team.{{apps}}
```

If the build or the release fails, the command says why and exits with an error; a version that was live keeps
serving. `nook build-logs leave-tracker` shows the build output again.

## 4. Open it

```sh
nook open leave-tracker
```

People open apps in the browser like any website. They sign in once, and by default every member of the workspace
can open the app; [access modes](/docs/concepts/access/) narrow or widen that. The app receives the visitor's email
in the `X-Nook-Email` header, so it needs no login of its own.

## 5. Configure, watch, share

Set variables and secrets. Each change releases a new deployment of the same image, without rebuilding:

```sh
nook env set leave-tracker LOG_LEVEL=info
nook env set leave-tracker --secret SMTP_PASSWORD=-
```

`KEY=-` reads the value from standard input, which keeps it out of your shell history. Secret values are encrypted
and never shown again; setting them needs a workspace admin.

Follow the app's output, and give someone outside the workspace access by email:

```sh
nook logs leave-tracker --follow
nook access grant leave-tracker kim@partner.example
```

## 6. Roll back

Every deployment keeps its image and its environment. If a release goes wrong, put the previous one back:

```sh
nook rollback leave-tracker
```

It releases the earlier image with the environment it had, through the same health check. `nook deployments list
leave-tracker` shows the history; `--to <number>` picks another one.

## Next

- [Apps](/docs/concepts/apps/): what `nook.toml` controls, limits, and stopping and starting.
- [Sleep and wake](/docs/concepts/sleep-and-wake/): why an app you have not used for a while takes a moment.
- [App databases](/docs/concepts/databases/): `nook db create leave-tracker` gives it PostgreSQL.

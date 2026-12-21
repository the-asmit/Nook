---
title: Deployments and rollback
seoTitle: "Deployments, health checks and rollback"
description: What happens between nook deploy and a new version serving, why a failed release changes nothing, and how rolling back works.
---

A deployment is one version of an app: an image together with the environment it runs with. Every `nook deploy`,
every change to the environment and every rollback creates one, numbered per app, so the history always shows what
ran and when.

## From folder to live

1. **Upload.** The CLI packs the folder into an archive (skipping what `.dockerignore` and `.nookignore` list) and
   uploads it directly to object storage, which checks its size and checksum.
2. **Queue.** The deployment waits for a node with a free build slot. A newer deploy of the same app replaces one
   still waiting.
3. **Build.** A node builds the Dockerfile with BuildKit in a fresh, unprivileged container of its own, with limits
   (2 GB of memory, two CPUs and 15 minutes by default) and the app's own layer cache. The image goes to Nook's
   private registry and is referenced by its digest from then on.
4. **Release.** The new version starts next to the old one, from the image by digest, with the environment sealed
   for this deployment. Once it answers its health check, traffic switches to it, and the old one keeps serving for
   ten seconds (`NOOK_ROLLOUT_DRAIN`) so requests in flight can finish.

`nook deploy` follows all of this and prints the build output as it happens. In the dashboard, the app's
Deployments page shows the same steps live.

## Statuses

| Status      | Meaning                                                                       |
| ----------- | ----------------------------------------------------------------------------- |
| Queued      | Uploaded, waiting for a node to build it                                      |
| Building    | A node is building the image                                                  |
| Built       | The image exists; it is released next (or when a stopped app is started)      |
| Deploying   | The new version is starting and has to pass its health check                  |
| Live        | It serves the app                                                             |
| Superseded  | It was live and a newer deployment replaced it, or newer code went live first |
| Rolled back | It was live and a rollback replaced it                                        |
| Failed      | The build or the release failed; the reason is on the deployment              |
| Cancelled   | Cancelled with `nook deployments cancel`, or replaced while still waiting     |

While a new deployment builds or starts, the app keeps serving its live version and stays Running.

## When a release fails

A new version that does not pass its health check within its startup timeout (60 seconds unless `nook.toml` says
otherwise), or that exits, is removed again. The deployment fails with the reason and the last lines the app
printed; the live version was never touched. Builds that fail because of the infrastructure (a node going away, a
lost connection) are retried on another node, up to three attempts in all; a build error in the Dockerfile is not.

See [Troubleshooting](/docs/troubleshooting/) for the messages and what to do about them.

## Environment changes

`nook env set` and `nook env unset` release a new deployment with the live image and the new environment, through
the same health check. Nothing is rebuilt. Values are encrypted at rest; each deployment keeps its own sealed copy, so
a later change never alters what an earlier deployment ran with.

## Rolling back

```sh
nook rollback standup-bot             # the previous live deployment
nook rollback standup-bot --to 14     # a particular one
```

A rollback releases an earlier deployment's image with the environment that deployment had, as a new deployment with
its own number. It goes through the health check like any release, so a rollback to a version that no longer
starts fails safely too.

Nook keeps the 10 newest images of each app (`NOOK_IMAGE_RETENTION_COUNT`). You can roll back to any deployment whose
image is still kept; source archives and build logs are kept for 30 days.

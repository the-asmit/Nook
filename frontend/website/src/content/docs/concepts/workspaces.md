---
title: Workspaces and roles
seoTitle: "Workspaces, roles and quotas for teams"
description: A workspace holds a team's apps and members. Who may do what inside one, how people join, and the quotas that bound it.
---

A workspace is the unit everything else belongs to: apps, their deployments, variables, access rules and databases.
Workspaces are fully separate. Someone who is not a member gets "not found" for everything inside one, never a hint
that it exists.

## Personal and team workspaces

Everyone gets a personal workspace at their first sign-in, for trying things out. For a team, create a workspace and
invite people to it:

```sh
nook workspace create team --name "Team"
nook workspace use team
```

The workspace's slug is part of every app's address: `<app>--team.{{apps}}`. The CLI picks the workspace from
`--workspace`, then `NOOK_WORKSPACE`, then `workspace` in `nook.toml`, then the one chosen with `nook workspace use`.

## Roles

Each member has one role: owner, admin or member. Higher roles can do everything the lower ones can.

| Action                                               | Member | Admin | Owner |
| ---------------------------------------------------- | :----: | :---: | :---: |
| Deploy, roll back, stop and start apps; read logs    |  yes   |  yes  |  yes  |
| Set and remove plain environment variables           |  yes   |  yes  |  yes  |
| Set, change or remove secrets                        |   no   |  yes  |  yes  |
| Change who can open an app                           |   no   |  yes  |  yes  |
| Create, dump, rotate and delete app databases        |   no   |  yes  |  yes  |
| Delete apps                                          |   no   |  yes  |  yes  |
| Invite people, change members, rename the workspace  |   no   |  yes  |  yes  |
| Grant or remove the owner role, delete the workspace |   no   |  no   |  yes  |

A workspace always keeps at least one owner. The dashboard hides what your role cannot do; the server checks every
request itself either way.

## Invitations

Admins and owners invite people by email from the workspace's Invitations page. An invitation is also how someone
outside the [allowed email domains](/docs/sign-in/#who-may-sign-in) gets an account: it lets that address sign in
and join. Invitations stay open for seven days (`NOOK_INVITATION_TTL`).

## Instance admins

Instance admins run the installation rather than a workspace. They are the addresses listed in
`NOOK_BOOTSTRAP_ADMIN_EMAILS`, and they manage nodes, users (disabling someone ends all their sessions and API tokens
at once), workspace quotas, sign-in settings and the app database server, from the dashboard's Admin pages or with
`nook node` and `nook admin`.

## Quotas

Each workspace has limits, so one team cannot take a shared installation's capacity:

| Limit                  | Default | Set with                           |
| ---------------------- | ------- | ---------------------------------- |
| Apps                   | 20      | `NOOK_QUOTA_MAX_APPS`              |
| Builds at once         | 2       | `NOOK_QUOTA_MAX_CONCURRENT_BUILDS` |
| Memory of running apps | 8192 MB | `NOOK_QUOTA_MAX_MEMORY_MB`         |
| App databases          | 5       | `NOOK_QUOTA_MAX_DATABASES`         |

Instance admins can give a workspace its own limits with `nook admin quota set`. Sleeping and stopped apps reserve
no memory, so they do not count toward the memory limit. One person can own at most ten team workspaces
(`NOOK_QUOTA_MAX_OWNED_WORKSPACES`).

## The audit log

Every security-relevant change (deployments and rollbacks, access grants, variables and secrets, members and roles,
sign-in settings, nodes) is written to the audit log in the same database transaction as the change itself, so one
never happens without the other. Records cannot be changed or deleted and never contain secret values.

Read it in the dashboard under **Admin, Audit log**, newest first, filtered by person (email address), action, app and
date:

| Who                     | Sees                                                                                                                     |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Workspace admins/owners | Their workspace's entries, one workspace at a time                                                                       |
| Instance administrators | Every workspace's entries and the installation's own (sign-ins, nodes, settings), with the address each action came from |
| Members                 | Not that workspace's entries: the page and the API refuse them (their personal workspace is theirs to read)              |

The same entries come from the API: `GET /api/v1/workspaces/<workspace>/audit` and, for instance administrators,
`GET /api/v1/admin/audit`, with `actor`, `action` (one action such as `deployment.rollback`, or an area such as
`deployment`), `app`, `since` and `until` as filters.

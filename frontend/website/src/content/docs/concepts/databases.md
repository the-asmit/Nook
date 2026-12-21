---
title: App databases and backups
seoTitle: "PostgreSQL databases for apps, with backups"
description: Give an app its own PostgreSQL database with one command. How the server is run, backed up, moved to another node and restored.
---

An app that needs to keep data gets a PostgreSQL database of its own:

```sh
nook db create team-notes
```

The app receives `DATABASE_URL` as a secret and is released again, without a rebuild, so it can connect right away.
Creating, dumping, rotating and deleting databases needs a workspace admin or owner.

## One server, a database per app

An installation runs one PostgreSQL server for all app databases, started when the first database is requested. It
is the `nook-postgres` image (PostgreSQL with WAL-G for backups), running as a non-root container on its own filtered
network. Nook places it on a node labeled `nook.database=true`, or else on the node with the most free memory, and it
reserves memory there like an app (512 MB by default).

Each app gets one database and one role, and nothing else:

- The role can connect only to its own database; `CONNECT` is revoked from everyone else.
- Its password is stored as a SCRAM verifier on the server and sealed with the master key in Nook; it never appears
  in logs, the audit log or the API.
- Connections use TLS (`sslmode=require`) and each role may open up to 20 connections
  (`NOOK_APPDB_CONNECTION_LIMIT`).
- Only apps can reach the server, and only its current address, through the nodes' firewall.

Nook's own PostgreSQL is never shared with apps.

## Backups

Every change is archived continuously to object storage: PostgreSQL's write-ahead log is shipped at least once a
minute (`NOOK_APPDB_ARCHIVE_TIMEOUT`), and a full base backup is taken after each start and then daily. Backups are
encrypted with a key derived from the master key and kept for seven days (`NOOK_APPDB_RETENTION`).

```sh
nook db info team-notes        # size, connections, archiving and the last backup
nook admin db status           # the server, its archiving, backups and history (instance admins)
```

## Failover by restore

If the server's node dies, Nook starts a new server on another node from the latest base backup and all archived
log, points every app at it, and takes a fresh backup. Writes from the last moment before the failure that were not
yet archived, at most about a minute's worth by default, are lost. The old server is fenced off: apps can reach only
the new one, and when the old node comes back its server is stopped, never used again. Its volume is kept for a week
in case someone needs to recover those last writes.

A planned move loses nothing: it stops the server cleanly and archives the last log before restoring elsewhere.

```sh
nook admin db failover --to worker-2
```

## Dumps, passwords and deleting

```sh
nook db dump team-notes --file team-notes.sql   # a SQL export, made on the server's node
nook db rotate-password team-notes              # a new password; the app is released with it
nook db delete team-notes --yes                 # drops the database and role
```

A dump stays downloadable for an hour. After a delete, the data remains only in backups, until they age out.
`DATABASE_URL` is managed by Nook: it cannot be set or removed with `nook env`.

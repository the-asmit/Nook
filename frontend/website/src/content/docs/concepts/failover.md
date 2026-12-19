---
title: Nodes and failover
description: How Nook notices a worker node is gone and moves its apps, how to take a node out for maintenance, and how nodes are trusted.
---

A node is a server running Docker and `nook-agent`. Apps are placed on nodes by the memory and CPU they reserve,
choosing the node they fit best, and any node can take any app. When a node goes away, its apps start elsewhere.

## Noticing a dead node

Every agent sends a heartbeat every five seconds over its connection to the control plane. Times are taken from the
control plane's clock, never the node's.

| After without a heartbeat | The node is                                                    |
| ------------------------- | -------------------------------------------------------------- |
| 15 seconds                | Suspect: nothing moves yet, a short network blip costs nothing |
| 30 seconds                | Dead: its apps are started on other nodes                      |

A node that sends a heartbeat again becomes ready again. `NOOK_HEARTBEAT_INTERVAL` and `NOOK_NODE_DEAD_AFTER` change
the timings.

## Moving the apps

Every two seconds the control plane looks for apps on dead nodes and starts each of them on another node, through
the same release path as a deployment: the replacement must pass its health check before it serves. Sleeping apps
simply wake somewhere else on their next request.

An app is back roughly 30 seconds (the dead threshold) plus its own start and health check after its node stopped
answering. Each app runs as a single instance, so this is a short outage, not none: Nook moves apps, it does not keep spare
copies running.

Only the database decides which instance serves an app. When a dead node comes back, the containers it was still
running are not routed to; the agent removes them when it reconnects. The [app database server](/docs/concepts/databases/#failover-by-restore)
fails over the same way, by restoring its backups on another node.

## Maintenance: draining a node

```sh
nook node drain worker-2      # moves every app off, waits until done
nook node undrain worker-2    # makes the node available again
```

Draining starts each app on another node first and stops the old one only once the new one is healthy, so nothing is
interrupted. Nothing new is placed on a draining node. Remove a node for good with `nook node remove`, which revokes
its certificates and disconnects its agent.

## How nodes are trusted

A node joins with a single-use token that expires after an hour, and checks the control plane's certificate against
the CA hash in the join command before sending the token. It then gets a client certificate from Nook's internal CA,
valid for seven days and renewed automatically with a new key; every connection is checked against the database, so
a removed node is cut off at once. Agents only ever connect out to the control plane (gRPC with TLS 1.3 and mutual
TLS), so nodes need no inbound ports for it.

## More than one control plane

You can run several `nook-server` instances against the same Postgres and Redis. Work that only one may do, like
detecting dead nodes and moving apps, runs on whichever instance holds a lock in Postgres; if it stops, another takes
over within seconds. All instances must share the same CA file and master key.

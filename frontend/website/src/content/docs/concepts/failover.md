---
title: Nodes and failover
seoTitle: "Nodes and failover: when a server goes down"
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
valid for seven days by default (`NOOK_NODE_CERT_TTL`, from one hour to 90 days, in the
[configuration reference](/docs/reference/configuration/)). The agent renews it with a new key once half its lifetime
has passed, checking when it starts, whenever it connects and every ten minutes, so any session in that time renews
it. Every connection is checked against the database, so a removed node is cut off at once. Agents only ever connect
out to the control plane (gRPC with TLS 1.3 and mutual TLS), so nodes need no inbound ports for it.

## When a node's certificate expires

A node that stays off past its certificate's lifetime cannot connect again: the control plane refuses expired
certificates. It goes dead, its apps move to other nodes, and an app database server on it is replaced by a restore
on another node. When the agent starts again it stops at once with one line in its log:

```text
node certificate expired on 2026-12-18 07:38 UTC; re-join with: nook-agent join --server cp.example.com:9443 --token <join token> --ca-hash sha256:... --state-dir /var/lib/nook-agent ...
```

The dashboard's **Nodes** page shows the node as **Certificate expired**, with the same steps under **Join again**:

1. An admin creates a join token (`nook node join-token create`, or **Join tokens** in the dashboard).
2. On the node, run the join command it prints, as the user and with the environment that runs `nook-agent`, so it
   uses the agent's state directory (`NOOK_AGENT_STATE_DIR`, by default `/var/lib/nook-agent`; otherwise add
   `--state-dir`).
3. Start the agent again: `nook-agent run`, or restart its service.

The node joins again as itself: it keeps its ID, name and labels, and what is still on it (stopped apps, a database
server's volume) stays under its care. The agent proves that it holds the key of the node's last certificate, and the
join token is still needed, so an expired certificate on its own lets nobody in. A node that was removed cannot
join again as itself; move its state directory away and join the machine as a new node.

## More than one control plane

You can run several `nook-server` instances against the same Postgres and Redis. Work that only one may do, like
detecting dead nodes and moving apps, runs on whichever instance holds a lock in Postgres; if it stops, another takes
over within seconds. All instances must share the same CA file and master key.

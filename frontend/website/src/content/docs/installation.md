---
title: Installation
description: Run Nook on one Linux server, then add more servers as worker nodes. What each piece needs, and the commands to start them.
---

Nook is three programs and four services you already know. Today you build it from source; the one-line installer
on the [install page](/install/) arrives with the first release and will automate the same steps.

## What you need

- **Linux servers with Docker Engine**, amd64 or arm64. One server is enough to start; every server you add becomes
  a worker node that runs apps.
- **PostgreSQL** for Nook's own state, and **Redis** for its queues and coordination.
- **S3-compatible object storage** such as MinIO or Cloudflare R2, for source archives, build logs and database
  backups.
- **A container registry**: CNCF Distribution, set up for Nook's token authentication as shown
  [below](#3-the-registry).
- **Two names in DNS**: one for the dashboard and API (in these docs `{{dashboard}}`), and an apps domain with a
  wildcard record (`*.{{apps}}`) pointing at the gateway. A separate registrable domain for apps keeps their cookies
  apart from the dashboard's.
- **A way to sign in**: an OpenID Connect provider, Google, a GitHub App, or an SMTP server for email and password
  accounts. See [Sign-in setup](/docs/sign-in/).

Outside development (`NOOK_ENV=production`) Nook refuses to start unless every connection uses TLS: the dashboard,
Postgres, Redis, storage, the registry and the identity provider.

## The pieces

| Program        | Runs on                   | Listens on                                 | Does                                                                  |
| -------------- | ------------------------- | ------------------------------------------ | --------------------------------------------------------------------- |
| `nook-server`  | one or more servers       | `:3002` (dashboard, API), `:9443` (agents) | The control plane: API, dashboard, builds queue, scheduling, failover |
| `nook-gateway` | the server facing the web | `:80`, `:443`                              | Terminates TLS, signs visitors in, checks access, proxies to apps     |
| `nook-agent`   | every worker node         | nothing public (it dials out to `:9443`)   | Builds images and runs app containers through Docker                  |

Agents always connect out to the control plane over gRPC with mutual TLS, so worker nodes need no open ports
except for the gateway's traffic to apps on the private network.

## Build the programs and images

From a clone of the Nook source, with Go, Node.js and Docker installed:

```sh
make build          # bin/nook-server, bin/nook, bin/nook-agent, bin/nook-gateway
make docker-build   # nook-server, nook-agent, nook-gateway and nook-postgres images
```

The images are distroless and run as non-root users. `nook-postgres` is the image Nook uses for
[app databases](/docs/concepts/databases/): push it to a registry your nodes can pull from and set
`NOOK_APPDB_IMAGE` to it, pinned by digest. Leaving that variable empty turns app databases off.

## Start a single server

### 1. The services

Run PostgreSQL, Redis, the object storage and the registry where the control plane can reach them over TLS, with
credentials of their own for Nook. Managed services work for PostgreSQL, Redis and storage.

### 2. The master key

Nook seals app environment variables and secrets with a master key. Create it once and keep a copy somewhere safe;
without it, sealed values cannot be read.

```sh
bin/nook-server secrets init --out /etc/nook/secrets.key
```

### 3. The registry

The registry serves TLS with a certificate from Nook's own CA, which the first command creates if it does not exist
yet. Name the address worker nodes use to reach the registry:

```sh
NOOK_PKI_CA_PATH=/var/lib/nook-server/pki/ca.pem \
  bin/nook-server registry-cert --out /etc/nook/registry-tls --names registry.internal
```

Mount the four files it writes (`tls.crt`, `tls.key`, `ca.crt`, `token-ca.crt`) into the registry container. Run the command
again before the certificate expires; it renews only when renewal is due.

#### Its configuration

Nook's registry is CNCF Distribution with its images in your object storage. Nook signs a short-lived token for
every pull and push, scoped to one app's repository, so the registry only has to trust Nook's token CA (`token-ca.crt`), which signs nothing but those tokens. The settings that
matter:

```yaml title="registry config.yml"
storage:
  s3:
    regionendpoint: https://storage.internal
    bucket: nook-registry
    region: us-east-1
  redirect:
    disable: true # nodes fetch blobs through the registry, never from storage
  delete:
    enabled: true # Nook removes images it no longer keeps
http:
  addr: :5000
  tls:
    certificate: /certs/tls.crt
    key: /certs/tls.key
auth:
  token:
    realm: https://nook.invalid/registry/token # required, but unused: Nook hands out the tokens
    service: nook-registry # NOOK_REGISTRY_SERVICE
    issuer: nook # NOOK_REGISTRY_TOKEN_ISSUER
    rootcertbundle: /certs/token-ca.crt
```

Pass the storage keys as `REGISTRY_STORAGE_S3_ACCESSKEY` and `REGISTRY_STORAGE_S3_SECRETKEY`, and mount the four
files above at `/certs`.

### 4. The configuration

Every setting is an environment variable; the [configuration reference](/docs/reference/configuration/) lists and
explains each one. The ones a server cannot start without:

```ini title="nook-server"
NOOK_ENV=production
NOOK_PUBLIC_URL=https://{{dashboard}}
NOOK_APPS_BASE_URL=https://{{apps}}
NOOK_POSTGRES_URL_FILE=/run/secrets/postgres-url
NOOK_REDIS_URL_FILE=/run/secrets/redis-url
NOOK_GATEWAY_SECRET_FILE=/run/secrets/gateway-secret
NOOK_SECRETS_KEY_FILE=/etc/nook/secrets.key
NOOK_S3_ENDPOINT=https://storage.internal
NOOK_S3_ACCESS_KEY_ID=nook
NOOK_S3_SECRET_ACCESS_KEY_FILE=/run/secrets/s3-secret
NOOK_REGISTRY_ADDR=registry.internal:5000
NOOK_AUTH_METHODS=oidc
NOOK_BOOTSTRAP_ADMIN_EMAILS=you@your-company.example
```

Any variable can be read from a file by adding `_FILE` to its name; use that for every secret. The gateway secret is
any long random value, the same for the server and the gateway:

```sh
openssl rand -hex 32 > /run/secrets/gateway-secret
```

### 5. The control plane

Start `nook-server` (the binary, or the `nook-server` image with the CA directory on a volume). It applies its
database migrations, creates the internal CA on the first start and serves the dashboard on `:3002`. Give it a
certificate with `NOOK_HTTP_TLS_CERT_PATH` and `NOOK_HTTP_TLS_KEY_PATH`, or put it behind a TLS proxy listed in
`NOOK_HTTP_TRUSTED_PROXIES`.

```sh
curl -fsS https://{{dashboard}}/readyz
```

### 6. The gateway

The gateway needs the apps domain, the control plane's internal address and the shared secret. With the default
`NOOK_GATEWAY_TLS_MODE=acme` it obtains certificates on demand, only for app hosts that exist.

```ini title="nook-gateway"
NOOK_ENV=production
NOOK_APPS_BASE_URL=https://{{apps}}
NOOK_GATEWAY_CONTROL_PLANE_URL=https://nook-server.internal:3002
NOOK_GATEWAY_SECRET_FILE=/run/secrets/gateway-secret
NOOK_REDIS_URL_FILE=/run/secrets/redis-url
NOOK_GATEWAY_ACME_EMAIL=ops@your-company.example
```

### 7. The first node

Sign in to the dashboard with a bootstrap admin address, then install the CLI on your machine and create a join
token:

```sh
nook login https://{{dashboard}}
nook node join-token create
```

It prints the exact command to run on the server. Join once, then keep the agent running:

```sh
nook-agent join --server {{dashboard}}:9443 --token nook_join_… --ca-hash sha256:…
nook-agent run
```

The agent pins the CA by its hash and refuses to send the token anywhere else. Join tokens are single-use and expire
after an hour.

## Add worker nodes

Every node runs only Docker and `nook-agent`. On each new server:

1. Create a join token with `nook node join-token create` and run the printed `nook-agent join` command there.
2. Set `NOOK_AGENT_ADVERTISE_ADDR` to the node's private address: app ports are published only on it.
3. Set `NOOK_AGENT_GATEWAY_ADDRS` to the gateways' addresses. The agent's firewall lets only them reach app
   containers.
4. Start `nook-agent run` as a service (the `nook-agent` image runs it with the Docker socket mounted).

The nodes and the gateway must share a private network: traffic from the gateway to apps is plain HTTP inside it,
and an agent refuses a public advertise address unless you say otherwise. Check the result with:

```sh
nook node list
```

A new node shows `ready` within a few seconds of its first heartbeat. To prefer one node for the app database
server, label it: `nook node label <name> nook.database=true`.

## Running the agent in a container

The agent image needs the Docker socket and the node's identity on a volume; it runs read-only with every capability
dropped. Use the same mounts for `join` and `run`:

```sh
docker run -d --name nook-agent --restart unless-stopped --network host \
  --read-only --cap-drop ALL --security-opt no-new-privileges \
  --group-add "$(stat -c %g /var/run/docker.sock)" \
  -v /var/run/docker.sock:/var/run/docker.sock \
  -v /var/lib/docker:/var/lib/docker:ro \
  -v nook-agent:/var/lib/nook-agent \
  nook-agent:<version> run
```

Access to the Docker socket is root on that machine, so run agents only on servers dedicated to Nook.

## Next

[Deploy your first app](/docs/quickstart/), or read how [sign-in](/docs/sign-in/) is set up for your provider.

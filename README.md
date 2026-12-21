<p align="center">
  <a href="https://nook.example/"><img src=".github/assets/nook-mark.svg" width="56" height="56" alt="Nook"></a>
</p>

<h1 align="center">Nook</h1>

<p align="center">
  <strong>A private cloud for your team's internal tools.</strong><br>
  Deploy any app with a Dockerfile to servers you own, behind your team's sign-in,<br>
  asleep when nobody uses it and moved when a machine fails.
</p>

<p align="center">
  <a href="https://nook.example/docs/">Documentation</a> ·
  <a href="https://nook.example/docs/installation/">Install</a> ·
  <a href="https://nook.example/docs/quickstart/">Quickstart</a> ·
  <a href="LICENSE">License</a>
</p>

<p align="center">
  <a href=".github/assets/nook-launch.mp4"><img src=".github/assets/nook-launch.png" width="860" alt="A 30-second tour of Nook (video): from a folder to a private address, and the apps it runs"></a>
</p>

Every team builds small tools: a leave tracker, an on-call rota, a dashboard over a database. They deserve
better than a laptop under a desk, but rarely justify a platform team. Nook sits in between: one command turns a
folder into an app at a private address such as `https://leave-tracker--acme.apps.example.com`, which only the
people you choose can open.

```sh
cd leave-tracker
nook deploy        # pack, upload, build, release; ends with the app's address
```

## What you get

- **One-command deploys.** `nook deploy` uploads the folder, builds the image on one of your machines with
  rootless BuildKit and releases it once its health check passes. The previous version serves until then.
- **Sign-in in front of every app.** Visitors sign in with Google, GitHub, your OpenID Connect provider or email
  and password, with optional two-factor. Choose who may open each app: the workspace, its admins, or people you
  add by email.
- **Apps that sleep.** An idle app stops and gives its memory back; the next visit wakes it in seconds.
- **Failover by itself.** When a machine goes quiet Nook marks it suspect, then dead, and starts its apps on the
  machines that are left. Draining a machine moves apps without a failed request.
- **A database for any app.** `nook db create` gives an app its own PostgreSQL database and a `DATABASE_URL`, with
  changes archived to your storage at least every minute, encrypted, and restored on another machine if its own
  fails.
- **Rollbacks with no rebuild.** Every deployment keeps its image; rolling back releases an earlier one as a new
  deployment, from the dashboard or the CLI.
- **Secrets that stay sealed.** Environment values are encrypted with AES-256-GCM; secrets are never shown again,
  logged or returned by the API.
- **Built for hostile code.** Images that run as root are refused. Containers drop every capability, get a
  network of their own and an egress firewall. Every change people make is in the audit log.
- **A dashboard and a CLI.** Live build and app logs, deployments, environment, access, members, tokens, nodes
  and the database server, in light and dark.

## Quick install

On a Linux server with Docker, with a DNS record for the dashboard and a wildcard record for apps pointing at it:

```sh
curl -fsSL https://nook.example/install.sh | sh
```

It asks for the two domains and how people sign in, verifies the release it downloads, generates the secrets,
starts everything and prints the dashboard's address. Run it again to update or repair Nook; `sh -s -- --uninstall`
removes it. For the CLI alone, on macOS or Linux, use `sh -s -- --cli`; for Windows, download it from the
[releases](https://github.com/the-asmit/Nook/releases).

The [installation guide](https://nook.example/docs/installation/) covers the options, and how to run the pieces
yourself: several servers, or a PostgreSQL, Redis and storage you already have.

## Architecture at a glance

```text
                    visitors (HTTPS)
                          │
                 ┌────────▼────────┐     route and access lookups
                 │  nook-gateway   │─────────────────────────────┐
                 │ TLS, sign-in,   │                             │
                 │ access, wake-up │                    ┌────────▼────────┐
                 └────────┬────────┘                    │   nook-server   │  API, dashboard, builds,
             private net. │ HTTP                        │ (one or more)   │  scheduling, failover
                 ┌────────▼────────┐   gRPC, mutual TLS │                 │
                 │   nook-agent    │───────────────────►│                 │
                 │ Docker: builds, │   (agents dial out)└────────┬────────┘
                 │ apps, databases │                             │
                 └─────────────────┘           PostgreSQL · Redis · S3 storage · registry
```

- **`nook-server`** is the control plane: the REST API, the dashboard, the build queue, placement, and the
  failure detector, which runs on one elected leader among its instances.
- **`nook-agent`** runs on every worker node. It connects out to the control plane over gRPC with mutual TLS and
  short-lived certificates, builds images in locked-down BuildKit containers and runs apps as hardened containers.
- **`nook-gateway`** is the only public entry point. It terminates TLS (Let's Encrypt, your certificate or a proxy
  in front), signs visitors in, checks access and wakes sleeping apps.
- **`nook`** is the CLI: deploys, logs, environment, access, databases and administration.

## Building from source

You need Go 1.27, Node.js 26 (`frontend/.nvmrc`), Docker, GNU make and gcc. The Makefile installs every other
tool at a pinned version into `./bin`.

```sh
make build           # dashboard, then the four binaries into bin/
make test            # unit tests with the race detector
make test-integration  # plus integration tests against real Postgres, Redis and Dex (Docker)
make help            # every target
```

[DEVELOPMENT.md](DEVELOPMENT.md) covers the local development stack, running a node on your own machine, and the
checks CI runs.

## License

Nook is licensed under the [PolyForm Shield License 1.0.0](LICENSE). In plain words:

- You may use Nook for free, run it for your own organization, and change it.
- If you share Nook or a changed version, include the license and the `Required Notice:` line at the top of
  [LICENSE](LICENSE).
- You may not sell Nook, or use it to offer a product or service that competes with Nook.

The [LICENSE](LICENSE) file is the binding text; this summary does not replace it.

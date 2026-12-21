# Developing Nook

How to run Nook on one machine, change it and check it the way CI does. For installing Nook on servers, see the
installation guide on the website (its source is `frontend/website/src/content/docs/installation.md`).

## Prerequisites

Linux or macOS (on Windows, WSL2 with the checkout on the Linux file system).

| Tool                | Version                                 | Notes                                                                      |
| ------------------- | --------------------------------------- | -------------------------------------------------------------------------- |
| Go                  | as in `go.mod`                          |                                                                            |
| Docker              | Engine or Desktop with the containerd image store | Multi-arch `--load` builds need it                               |
| Node.js             | `frontend/.nvmrc`                       | `make` refuses other versions; `nvm install` reads the file                |
| GNU make, git, curl | any recent                              |                                                                            |
| gcc                 | any recent                              | Go's race detector and sqlc need it                                        |

golangci-lint, govulncheck, goose, sqlc, GoReleaser, buf and the protoc plugins are installed at pinned versions
into `./bin` on first use; nothing is installed globally.

## The development stack

```sh
make dev-up       # creates or updates .env, starts Postgres, Redis, MinIO, the registry, Dex and Mailpit
make run-server   # builds the dashboard and nook-server and runs it on http://localhost:3002
```

The addresses are fixed: the dashboard and API on <http://localhost:3002>, the gateway on `:8090`, the Vite dev
server on `:5173`. `cd frontend/dashboard && npm run dev` serves the dashboard with hot reload and proxies the API to
the running server (sign in on :3002 first; the session cookie is shared).

Sign in through Dex, the development identity provider. Its users have random passwords in `.env`:

| User                   | Password variable      | Can sign in?                              |
| ---------------------- | ---------------------- | ----------------------------------------- |
| `alice@nook.test`      | `DEX_ALICE_PASSWORD`   | yes: allowed domain, and instance admin   |
| `bob@partner.test`     | `DEX_BOB_PASSWORD`     | only after someone invites him            |
| `mallory@outside.test` | `DEX_MALLORY_PASSWORD` | never (shows "not invited")               |

Or create an email and password account at <http://localhost:3002/signup>. Every email Nook sends in development
lands in Mailpit at <http://localhost:8025>.

`make dev-down` stops the stack and keeps its data volumes. If `make dev-up` says a port is not published, another
program holds it: set a free one with the matching `*_PORT` variable in `.env` and run `make dev-down dev-up`.

## A node, a gateway and an app

```sh
make build
bin/nook login http://localhost:3002
bin/nook node join-token create     # prints the join command
bin/nook-agent join --state-dir .nook-dev/agent --server 127.0.0.1:9443 --token nook_join_... --ca-hash sha256:...
make run-agent                      # this machine as a worker node, with the settings from .env
make run-gateway                    # apps at http://<app>--<workspace>.apps.localhost:8090
```

```sh
cd examples/hello-go
../../bin/nook deploy               # pack, upload, build, release; ends with the app's address
../../bin/nook open hello-go        # sign in as alice@nook.test
../../bin/nook logs hello-go --follow
```

`examples/notes-go` uses an app database: build the database server image once with `make docker-postgres`, then
`nook deploy` and `nook db create notes-go`.

`make docker-build` builds the four images and `make docker-run` runs the server, agent and gateway images against
the development stack (stop `run-server`, `run-agent` and `run-gateway` first; `make docker-stop` removes them).

## Checks

CI runs all of these; run the ones your change touches before you push.

```sh
make lint               # golangci-lint, including integration-tagged files
make test               # unit tests with the race detector
make test-integration   # plus integration tests against real Postgres, Redis, Dex and the registry (Docker, no internet)
make test-e2e-internet  # end-to-end tests that need the internet
make frontend-check     # dashboard and design package: lint, types, tests, build, generated API client
make test-e2e-ui        # dashboard end-to-end tests in Chromium on an installation of their own
make website-layout     # the website's panels at four widths in both themes
make vuln               # govulncheck
make shell-lint         # shellcheck on the installer and the other shell scripts
make release-snapshot   # every release archive, unpublished, into dist/
```

After changing generated sources, regenerate and commit the output:

| You changed                    | Run                   |
| ------------------------------ | --------------------- |
| SQL in `internal/store/queries` or a migration | `make sqlc`  |
| a `.proto` file                | `make proto`          |
| `api/openapi.yaml`             | `make frontend-api`   |
| a `Config` field or a command  | `make website-ref`    |

New migrations come from `make migrate-new name=<name>`; committed migrations are never edited. `make help` lists
every target.

## Releasing

A release is a tag on `main`, pushed on its own:

```sh
git tag -a v0.2.0 -m "Nook v0.2.0"
git push origin v0.2.0
```

`.github/workflows/release.yml` then runs every check on that commit, pushes the four images to ghcr.io, and
publishes the archives with checksums signed by the workflow itself (cosign, keyless). A tag with a suffix, such as
`v0.2.0-rc.1`, becomes a pre-release, which the installer only takes when asked with `--version`. If the workflow
fails, fix the cause and re-run its failed jobs; nothing is visible on the releases page until all of it is ready.

The installer is `deploy/install/install.sh`, which the website serves as `/install.sh` with its own address filled
in (`frontend/website/site.config.mjs`). It runs `deploy/single/setup.sh` from the release. `NOOK_DOWNLOAD_URL`
points it at another place with the same files, to try an unpublished build on a test server:

```sh
NOOK_DOWNLOAD_URL=http://mirror.internal/nook sh install.sh --version v0.2.0
```

## Configuration

Every binary is configured through environment variables, all documented in [.env.example](.env.example). `make env`
copies it to `.env` and later adds the variables it gains without changing your values. Any `NOOK_X` can be supplied
as a file with `NOOK_X_FILE`. Invalid configuration stops a process at startup with a list of every problem.

# Dashboard end-to-end tests

Playwright drives Chromium against a Nook installation of its own, which
the run starts (`stack.sh`) and removes again, data included. It shares
nothing with development and reads nothing from `.env`:

|                      | Development          | Playwright suite                                              |
| -------------------- | -------------------- | ------------------------------------------------------------- |
| Control plane        | `localhost:3002`     | `localhost:8180`                                              |
| Gateway              | `localhost:8090`     | `localhost:8190`                                              |
| Services             | compose `nook-dev`   | compose `nook-e2e`, removed with its volumes                  |
| Postgres, Redis      | `.env`               | 5533, 6479                                                    |
| MinIO, registry, Dex | `.env`               | 9200 and 9201, 5100, 5656                                     |
| Agent                | `.nook-dev/agent`    | `.nook-e2e/agent`, firewall chain `NOOKE2E`, its own networks |
| CA, secrets          | `.nook-dev/`, `.env` | `.nook-e2e/`, new for every run                               |

Sharing a registry, bucket or Redis is not an option: a control plane
deletes the images and caches its own database does not know.

The setup signs in through Dex as `alice@nook.test` (an instance admin),
joins a node, creates the `pw-team` workspace with `bob@partner.test` in it
and deploys `examples/hello-go` as `pw-web` with the `nook` CLI.

```sh
(cd frontend && npx playwright install --with-deps chromium)   # once
make test-e2e-ui                              # builds, then runs the suite
make test-e2e-ui ARGS=--update-snapshots      # after a deliberate visual change
```

`visual.spec.ts` compares key pages in both themes with the images next to
it; times, addresses and generated values are masked. Logs stay in
`.nook-e2e/` (git-ignored). `NOOK_E2E_KEEP=1` leaves the installation
running to look around (`stack.sh down` removes it), and
`NOOK_E2E_SCREENSHOTS=<dir>` saves screenshots of the main pages.

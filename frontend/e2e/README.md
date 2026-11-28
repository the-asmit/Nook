# Dashboard end-to-end tests

Playwright drives Chromium against the real development stack, signing in
through Dex as `alice@nook.test` (an instance admin) and `bob@partner.test`
(a member of the `e2e-team` workspace the setup creates). The setup deploys
`examples/hello-go` as `e2e-web` with the `nook` CLI once; later runs reuse it.

```sh
make dev-up
make build                          # includes the dashboard
make run-server                     # in separate terminals
make run-agent                      # joined once, see the README
make run-gateway
npx --prefix frontend playwright install --with-deps chromium   # once
make test-e2e-ui
```

Passwords come from `.env` (`DEX_ALICE_PASSWORD`, `DEX_BOB_PASSWORD`) or
`NOOK_E2E_ALICE_PASSWORD` / `NOOK_E2E_BOB_PASSWORD`. Signed-in browser
states are written to `frontend/.playwright/` (git-ignored, mode 0600).
`NOOK_E2E_URL` points the tests at another server (default
`http://localhost:8080`). `NOOK_E2E_SCREENSHOTS=<dir>` also saves
screenshots of the main pages in light and dark mode there.

import { execFileSync } from "node:child_process";
import { chmodSync, cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { type APIRequestContext, type Browser, chromium, request } from "@playwright/test";

import { app, baseURL, emails, password, repo, stateDir, stateOf, workspace } from "./env";
import { stack } from "./global-teardown";

/** Signs a Dex user in through the real login form and saves the browser state. */
async function signIn(browser: Browser, user: "alice" | "bob") {
  const context = await browser.newContext({ baseURL });
  const page = await context.newPage();
  await page.goto("/auth/login?return_to=/");
  await page.locator('input[name="login"]').fill(emails[user]);
  await page.locator('input[name="password"]').fill(password(user));
  await page.locator('button[type="submit"]').click();
  await page.waitForURL((url) => url.origin === new URL(baseURL).origin && !url.pathname.startsWith("/auth"));
  await context.storageState({ path: stateOf(user) });
  chmodSync(stateOf(user), 0o600);
  await context.close();
}

/** A request context acting as the user, sending the session's CSRF token. */
async function apiAs(user: "alice" | "bob"): Promise<APIRequestContext> {
  const plain = await request.newContext({ baseURL, storageState: stateOf(user) });
  const me = (await (await plain.get("/api/v1/me")).json()) as { csrf_token: string };
  await plain.dispose();
  return request.newContext({
    baseURL,
    storageState: stateOf(user),
    extraHTTPHeaders: { "X-CSRF-Token": me.csrf_token, Origin: new URL(baseURL).origin },
  });
}

async function expectOK(what: string, response: Awaited<ReturnType<APIRequestContext["get"]>>) {
  if (response.ok()) return response;
  throw new Error(`${what}: ${response.status()} ${await response.text()}`);
}

/** Polls check every second until it returns true or the deadline passes. */
async function until(what: string, check: () => Promise<boolean>, timeoutMs: number) {
  const deadline = Date.now() + timeoutMs;
  while (!(await check())) {
    if (Date.now() > deadline) throw new Error(`timed out waiting until ${what}`);
    await new Promise((r) => setTimeout(r, 1000));
  }
}

/** Joins the suite's worker node with a one-time token, kept out of logs. */
async function joinAgent(alice: APIRequestContext) {
  const res = await expectOK(
    "create a join token",
    await alice.post("/api/v1/join-tokens", { data: { max_uses: 1, expires_in_seconds: 600 } }),
  );
  const { join_command: command } = (await res.json()) as { join_command: string };
  const file = join(stateDir, "join-command");
  writeFileSync(file, `${command}\n`, { mode: 0o600 });
  stack("agent", file);
  await until(
    "the node is ready",
    async () => {
      const nodes = (await (await alice.get("/api/v1/nodes")).json()) as { items: { status: string }[] };
      return nodes.items.some((n) => n.status === "ready");
    },
    120_000,
  );
}

/** Deploys examples/hello-go as the suite's app with the real nook CLI. */
function deploy(token: string) {
  const dir = mkdtempSync(join(tmpdir(), "nook-pw-"));
  try {
    cpSync(join(repo, "examples/hello-go"), dir, { recursive: true });
    writeFileSync(
      join(dir, "nook.toml"),
      `app = "${app}"\nport = 8080\nhealth_check_path = "/healthz"\nmemory_mb = 64\ncpu_millicores = 250\n`,
    );
    execFileSync(join(repo, "bin/nook"), ["deploy"], {
      cwd: dir,
      env: { ...process.env, NOOK_SERVER: baseURL, NOOK_TOKEN: token, NOOK_WORKSPACE: workspace },
      stdio: ["ignore", "ignore", "inherit"],
      timeout: 10 * 60_000,
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * Starts the suite's own installation (e2e/stack.sh) on a fresh database,
 * joins a worker node, creates the team workspace with bob in it, and
 * deploys the app. On failure the stack is stopped again.
 */
export default async function globalSetup() {
  stack("up");
  const browser = await chromium.launch();
  try {
    await signIn(browser, "alice");
    const alice = await apiAs("alice");
    await joinAgent(alice);

    // A team workspace with bob as a member (bob's domain is not allowed
    // on its own, so the invitation is what lets him sign in).
    await expectOK(
      "create the workspace",
      await alice.post("/api/v1/workspaces", { data: { name: "Playwright Team", slug: workspace } }),
    );
    await expectOK(
      "invite bob",
      await alice.post(`/api/v1/workspaces/${workspace}/invitations`, {
        data: { email: emails.bob, role: "member" },
      }),
    );
    await signIn(browser, "bob");

    const token = await expectOK(
      "create the setup token",
      await alice.post("/api/v1/tokens", { data: { name: "pw-setup", expires_in_days: 1 } }),
    );
    const { token: secret, metadata } = (await token.json()) as { token: string; metadata: { id: string } };
    try {
      deploy(secret);
    } catch (err) {
      // The CLI only says the deployment did not go live; the build log says why.
      const log = await alice.get(`/api/v1/workspaces/${workspace}/apps/${app}/deployments/1/build-log`);
      console.error(
        `build log of the setup deployment:\n${(await log.text()).split("\n").slice(-40).join("\n")}`,
      );
      throw err;
    } finally {
      await alice.delete(`/api/v1/tokens/${metadata.id}`);
    }
    await alice.dispose();
  } catch (err) {
    // NOOK_E2E_KEEP=1 keeps a failed setup's installation to look into.
    if (process.env["NOOK_E2E_KEEP"] !== "1") stack("down");
    throw err;
  } finally {
    await browser.close();
  }
}

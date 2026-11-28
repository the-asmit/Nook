import { execFileSync } from "node:child_process";
import { chmodSync, cpSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { type APIRequestContext, type Browser, chromium, request } from "@playwright/test";

import { app, authDir, baseURL, emails, password, stateOf, workspace } from "./env";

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

async function expectOK(
  what: string,
  response: Awaited<ReturnType<APIRequestContext["get"]>>,
  allowed: number[] = [],
) {
  if (response.ok() || allowed.includes(response.status())) return;
  throw new Error(`${what}: ${response.status()} ${await response.text()}`);
}

/** Deploys examples/hello-go as the e2e app with the real nook CLI. */
function deploy(token: string) {
  const dir = mkdtempSync(join(tmpdir(), "nook-e2e-"));
  cpSync(fileURLToPath(new URL("../../examples/hello-go", import.meta.url)), dir, { recursive: true });
  writeFileSync(
    join(dir, "nook.toml"),
    `app = "${app}"\nport = 8080\nhealth_check_path = "/healthz"\nmemory_mb = 64\ncpu_millicores = 250\n`,
  );
  execFileSync(fileURLToPath(new URL("../../bin/nook", import.meta.url)), ["deploy"], {
    cwd: dir,
    env: { ...process.env, NOOK_SERVER: baseURL, NOOK_TOKEN: token, NOOK_WORKSPACE: workspace },
    stdio: ["ignore", "ignore", "inherit"],
    timeout: 10 * 60_000,
  });
}

export default async function globalSetup() {
  const ready = await fetch(`${baseURL}/readyz`).catch(() => null);
  if (!ready?.ok)
    throw new Error(`nook-server is not ready at ${baseURL}: start the dev stack (see e2e/README.md)`);
  mkdirSync(authDir, { recursive: true, mode: 0o700 });

  const browser = await chromium.launch();
  try {
    await signIn(browser, "alice");
    const alice = await apiAs("alice");

    // A team workspace with bob as a member (bob's domain is not allowed
    // on its own, so the invitation is what lets him sign in).
    const created = await alice.post("/api/v1/workspaces", { data: { name: "E2E Team", slug: workspace } });
    await expectOK("create the workspace", created, [409]);
    const invited = await alice.post(`/api/v1/workspaces/${workspace}/invitations`, {
      data: { email: emails.bob, role: "member" },
    });
    await expectOK("invite bob", invited, [409]);
    await signIn(browser, "bob");

    // The app, deployed once; reruns reuse it and reset what the tests change.
    const existing = await alice.get(`/api/v1/workspaces/${workspace}/apps/${app}`);
    const live =
      existing.ok() &&
      ((await existing.json()) as { live_deployment: number | null }).live_deployment !== null;
    if (!live) {
      const token = await alice.post("/api/v1/tokens", { data: { name: "e2e-setup", expires_in_days: 1 } });
      await expectOK("create the setup token", token);
      const { token: secret, metadata } = (await token.json()) as { token: string; metadata: { id: string } };
      try {
        deploy(secret);
      } finally {
        await alice.delete(`/api/v1/tokens/${metadata.id}`);
      }
    }
    const appPath = `/api/v1/workspaces/${workspace}/apps/${app}`;
    await expectOK("reset access", await alice.put(`${appPath}/access`, { data: { mode: "workspace" } }));
    await expectOK(
      "reset the grant",
      await alice.delete(`${appPath}/access/grants/${encodeURIComponent("guest@partner.test")}`),
      [404],
    );
    await alice.dispose();
  } finally {
    await browser.close();
  }
}

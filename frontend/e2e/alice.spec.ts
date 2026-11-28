import { spawn } from "node:child_process";
import { cpSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import type { APIRequestContext, Page } from "@playwright/test";

import { app, baseURL, emails, password, stateOf, workspace } from "./env";
import { checkAccessibility, expect, screenshot, test } from "./fixtures";

test.use({ storageState: stateOf("alice") });
test.describe.configure({ mode: "serial" });

const appURL = `/w/${workspace}/apps/${app}`;

async function csrf(page: Page): Promise<Record<string, string>> {
  const me = (await (await page.request.get("/api/v1/me")).json()) as { csrf_token: string };
  return { "X-CSRF-Token": me.csrf_token, Origin: new URL(baseURL).origin };
}

async function latestDeployment(api: APIRequestContext) {
  const res = await api.get(`/api/v1/workspaces/${workspace}/apps/${app}/deployments?limit=1`);
  const body = (await res.json()) as { items: { number: number; status: string }[] };
  return body.items[0];
}

test("the apps list shows the app with its status and URL", async ({ page }) => {
  await page.goto(`/w/${workspace}`);
  await expect(page.getByRole("heading", { name: "Apps" })).toBeVisible();
  const row = page.getByRole("row", { name: new RegExp(app) });
  await expect(row.getByText("Running")).toBeVisible();
  await expect(row.getByRole("link", { name: new RegExp(`${app}--${workspace}`) })).toBeVisible();
  await expect(row.getByText(/by alice@nook\.test/)).toBeVisible();
  await checkAccessibility(page);
  await screenshot(page, "apps-list");
});

test("the overview shows the live instance", async ({ page }) => {
  await page.goto(`/w/${workspace}`);
  await page.getByRole("link", { name: app, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`${appURL}$`));
  await expect(page.getByRole("heading", { name: new RegExp(app) })).toBeVisible();
  await expect(page.getByText("Healthy", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Stop" })).toBeEnabled();
  await checkAccessibility(page);
  await screenshot(page, "app-overview");
});

/**
 * Opens the app as a visitor in another tab (through the gateway, signing
 * in with Dex if asked), so the app logs the request.
 */
async function visit(page: Page, path: string) {
  const visitor = await page.context().newPage();
  await visitor.goto(`http://${app}--${workspace}.apps.localhost:8090${path}`);
  const login = visitor.locator('input[name="login"]');
  if (await login.isVisible()) {
    await login.fill(emails.alice);
    await visitor.locator('input[name="password"]').fill(password("alice"));
    await visitor.locator('button[type="submit"]').click();
  }
  await expect(visitor.getByText("Hello from a Nook app")).toBeVisible();
  await visitor.close();
}

test("live logs stream the app's output, and pause, clear and resume work", async ({ page }) => {
  await page.goto(`${appURL}/logs`);
  await page.getByLabel("Since").selectOption("");
  const log = page.getByRole("log", { name: `Runtime logs of ${app}` });
  await expect(log).toContainText("listening on :8080");
  await expect(page.getByRole("status").filter({ hasText: "Live." })).toBeVisible();
  // A request made while the page watches arrives live.
  const first = `/e2e-live-${Date.now()}`;
  await visit(page, first);
  await expect(log).toContainText(`GET ${first}`);
  await screenshot(page, "logs");
  await page.getByRole("button", { name: "Pause" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Paused." })).toBeVisible();
  await page.getByRole("button", { name: "Clear" }).click();
  await expect(log).toContainText("No output in this period yet.");
  // What the app writes while paused arrives on resume.
  const second = `/e2e-paused-${Date.now()}`;
  await visit(page, second);
  await expect(log).not.toContainText(`GET ${second}`);
  await page.getByRole("button", { name: "Resume" }).click();
  await expect(log).toContainText(`GET ${second}`);
  await expect(log).not.toContainText(`GET ${first}`);
  await checkAccessibility(page);
});

test("a deployment's build log streams live while it builds", async ({ page }) => {
  // A real build: the CLI deploys the example again with a fresh token.
  const headers = await csrf(page);
  const token = await page.request.post("/api/v1/tokens", {
    headers,
    data: { name: "e2e-build", expires_in_days: 1 },
  });
  const { token: secret, metadata } = (await token.json()) as { token: string; metadata: { id: string } };
  const dir = mkdtempSync(join(tmpdir(), "nook-e2e-"));
  cpSync(fileURLToPath(new URL("../../examples/hello-go", import.meta.url)), dir, { recursive: true });
  writeFileSync(
    join(dir, "nook.toml"),
    `app = "${app}"\nport = 8080\nhealth_check_path = "/healthz"\nmemory_mb = 64\ncpu_millicores = 250\n`,
  );
  writeFileSync(join(dir, "build-marker.txt"), String(Date.now()));
  const before = (await latestDeployment(page.request))?.number ?? 0;
  const cli = spawn(fileURLToPath(new URL("../../bin/nook", import.meta.url)), ["deploy"], {
    cwd: dir,
    env: { ...process.env, NOOK_SERVER: baseURL, NOOK_TOKEN: secret, NOOK_WORKSPACE: workspace },
    stdio: "ignore",
  });
  const exited = new Promise<number | null>((resolve) => cli.on("exit", resolve));
  try {
    let number = 0;
    await expect
      .poll(
        async () => {
          const d = await latestDeployment(page.request);
          number = d && d.number > before && ["queued", "building"].includes(d.status) ? d.number : 0;
          return number;
        },
        { timeout: 120_000, intervals: [500] },
      )
      .toBeGreaterThan(0);
    await page.goto(`${appURL}/deployments/${number}`);
    await expect(page.getByText("Streaming the build log live.")).toBeVisible();
    await expect(page.getByRole("log", { name: `Build log of deployment #${number}` })).toContainText(
      "load build definition",
      { timeout: 120_000 },
    );
    await screenshot(page, "deployment-live-build-log");
    await expect(
      page
        .getByRole("heading", { name: `#${number}` })
        .locator("..")
        .getByText("Live", { exact: true }),
    ).toBeVisible({
      timeout: 300_000,
    });
    expect(await exited).toBe(0);
  } finally {
    cli.kill();
    await page.request.delete(`/api/v1/tokens/${metadata.id}`, { headers });
  }
});

test("access: restrict the app and grant an email", async ({ page }) => {
  await page.goto(`${appURL}/access`);
  await page.getByRole("radio", { name: "Restricted" }).check();
  await expect(page.getByText("Access set to restricted.")).toBeVisible();
  await page.getByLabel("Emails").fill("guest@partner.test");
  await page.getByRole("button", { name: "Grant access" }).click();
  await expect(
    page.getByRole("table", { name: "Email grants" }).getByText("guest@partner.test"),
  ).toBeVisible();
  await expect(page.getByRole("radio", { name: "Restricted" })).toBeChecked();
  await checkAccessibility(page);
  await screenshot(page, "access");
});

test("environment: setting a variable creates a deployment", async ({ page }) => {
  await page.goto(`${appURL}/environment`);
  await page.getByRole("button", { name: "Add variable" }).click();
  const dialog = page.getByRole("dialog", { name: "Add a variable" });
  await dialog.getByLabel("Name").fill("E2E_FLAG");
  await dialog.getByLabel("Value").fill(`run-${Date.now()}`);
  await dialog.getByRole("button", { name: "Save" }).click();
  const toast = page.getByText(/Saved\. Deployment #\d+ releases the change\./);
  await expect(toast).toBeVisible();
  const number = Number(/#(\d+)/.exec((await toast.textContent()) ?? "")?.[1]);
  const table = page.getByRole("table", { name: "Environment variables" });
  await expect(table.getByText("E2E_FLAG", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Deployments" }).click();
  const row = page.getByRole("row", { name: new RegExp(`#${number}\\b`) });
  await expect(row.getByText("Environment change")).toBeVisible();
  await expect(row.getByText("Live", { exact: true })).toBeVisible({ timeout: 180_000 });

  // A secret: typed into a masked field, never shown afterwards.
  await page.getByRole("link", { name: "Environment" }).click();
  await page.getByRole("button", { name: "Add variable" }).click();
  await dialog.getByLabel("Name").fill("E2E_SECRET");
  await dialog.getByLabel("Secret").check();
  await expect(dialog.getByLabel("Value")).toHaveAttribute("type", "password");
  await dialog.getByLabel("Value").fill("not-for-your-eyes");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(table.getByRole("row", { name: /E2E_SECRET/ }).getByLabel("Hidden value")).toBeVisible();
  await expect(page.getByText("not-for-your-eyes")).toHaveCount(0);
  await checkAccessibility(page);
  await screenshot(page, "environment");
});

test("deployments: roll back to an earlier deployment", async ({ page }) => {
  await page.goto(`${appURL}/deployments`);
  await expect(page.getByRole("table", { name: "Deployments" })).toBeVisible();
  await checkAccessibility(page);
  await screenshot(page, "deployments");
  const target = page.getByRole("button", { name: "Roll back" }).first();
  const row = target.locator("xpath=ancestor::tr");
  const to = /#(\d+)/.exec((await row.getByRole("link").first().textContent()) ?? "")?.[1];
  await target.click();
  const dialog = page.getByRole("dialog", { name: `Roll back to deployment #${to ?? ""}?` });
  await dialog.getByRole("button", { name: `Roll back to #${to ?? ""}` }).click();
  await expect(page.getByText(new RegExp(`Rolling back to #${to ?? ""} as deployment #\\d+`))).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`${appURL}/deployments/\\d+$`));
  const number = page.url().split("/").pop() ?? "";
  await expect(page.getByText(`Rollback to #${to ?? ""}`)).toBeVisible();
  const header = page.getByRole("heading", { name: `#${number}` }).locator("..");
  await expect(header.getByText("Live", { exact: true })).toBeVisible({ timeout: 180_000 });
});

test("account: create an API token, shown once, and revoke it", async ({ page }) => {
  await page.goto("/account");
  const name = `e2e-token-${Date.now()}`;
  await page.getByLabel("Token name").fill(name);
  await page.getByRole("button", { name: "Create token" }).click();
  const dialog = page.getByRole("dialog", { name: "Token created" });
  await expect(dialog.locator("code")).toHaveText(/^nook_pat_[a-z2-7]{52}$/);
  await dialog.getByRole("button", { name: "Done" }).click();
  await expect(dialog).toBeHidden();
  const row = page.getByRole("row", { name: new RegExp(name) });
  await expect(row).toBeVisible();
  await expect(page.getByText(/nook_pat_[a-z2-7]{52}/)).toHaveCount(0);
  await checkAccessibility(page);
  await row.getByRole("button", { name: `Revoke ${name}` }).click();
  await page
    .getByRole("dialog", { name: `Revoke ${name}?` })
    .getByRole("button", { name: "Revoke token" })
    .click();
  await expect(page.getByText(`Revoked ${name}.`)).toBeVisible();
});

test("admin: nodes are listed and a join token shows its command once", async ({ page }) => {
  await page.goto("/admin/nodes");
  const nodes = page.getByRole("table", { name: "Nodes" });
  await expect(nodes.getByText("Ready").first()).toBeVisible();
  await checkAccessibility(page);
  await screenshot(page, "admin-nodes");
  await page.getByRole("link", { name: "Join tokens" }).click();
  await page.getByRole("button", { name: "Create join token" }).click();
  const dialog = page.getByRole("dialog", { name: "Join token created" });
  await expect(dialog.locator("code")).toContainText("nook-agent join");
  await expect(dialog.locator("code")).toContainText("--ca-hash sha256:");
  await dialog.getByRole("button", { name: "Done" }).click();
  const active = page.getByRole("row").filter({ hasText: "Active" }).first();
  await active.getByRole("button", { name: /^Revoke/ }).click();
  await expect(page.getByText("Join token revoked.")).toBeVisible();
});

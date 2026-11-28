// Prepares a fresh development stack in CI for the dashboard's end-to-end
// tests: signs alice (a bootstrap admin) in through Dex and writes a
// `nook-agent join ...` command to .nook-dev/join-command (mode 0600), so
// the one-time join token never appears in a log.
import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { chromium } from "@playwright/test";

import { baseURL, emails, password } from "./env.ts";

const target = fileURLToPath(new URL("../../.nook-dev/join-command", import.meta.url));

const browser = await chromium.launch();
try {
  const context = await browser.newContext({ baseURL });
  const page = await context.newPage();
  await page.goto("/auth/login?return_to=/");
  await page.locator('input[name="login"]').fill(emails.alice);
  await page.locator('input[name="password"]').fill(password("alice"));
  await page.locator('button[type="submit"]').click();
  await page.waitForURL((url) => url.origin === new URL(baseURL).origin && !url.pathname.startsWith("/auth"));
  const me = await (await page.request.get("/api/v1/me")).json();
  const res = await page.request.post("/api/v1/join-tokens", {
    headers: { "X-CSRF-Token": me.csrf_token, Origin: new URL(baseURL).origin },
    data: { max_uses: 1, expires_in_seconds: 600 },
  });
  if (!res.ok()) throw new Error(`create a join token: ${res.status()} ${await res.text()}`);
  const { join_command: command } = await res.json();
  mkdirSync(fileURLToPath(new URL("../../.nook-dev/", import.meta.url)), { recursive: true, mode: 0o700 });
  writeFileSync(target, `${command}\n`, { mode: 0o600 });
  console.log("wrote .nook-dev/join-command");
} finally {
  await browser.close();
}

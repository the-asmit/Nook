import { app, stateOf, workspace } from "./env";
import { expect, test } from "./fixtures";

test.use({ storageState: stateOf("bob") });

test("a member sees no admin pages", async ({ page }) => {
  await page.goto(`/w/${workspace}`);
  await expect(page.getByRole("heading", { name: "Apps" })).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Main" });
  await expect(nav.getByRole("link", { name: "Members" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Nodes" })).toHaveCount(0);
  await page.goto("/admin/nodes");
  await expect(page.getByRole("heading", { name: "Instance administrators only" })).toBeVisible();
  await expect(page.getByRole("table", { name: "Nodes" })).toHaveCount(0);
});

test("a member cannot change access or secrets", async ({ page }) => {
  await page.goto(`/w/${workspace}/apps/${app}/access`);
  await expect(
    page.getByText("Only workspace admins and owners can change who can open the app."),
  ).toBeVisible();
  for (const radio of await page.getByRole("radio").all()) await expect(radio).toBeDisabled();
  await page.goto(`/w/${workspace}/apps/${app}/environment`);
  await expect(
    page.getByText(/Only workspace admins and owners can set, change or remove secrets/),
  ).toBeVisible();
});

test("a member reads only their own workspace's audit log", async ({ page }) => {
  await page.goto(`/w/${workspace}`);
  const nav = page.getByRole("navigation", { name: "Main" });
  // Owner of a personal workspace: the audit log is the one admin page.
  await nav.getByRole("link", { name: "Audit log" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Audit log" })).toBeVisible();
  const scope = page.getByLabel("Workspace");
  await expect(scope.locator("option")).toHaveCount(1);
  await expect(scope.locator("option", { hasText: "Playwright Team" })).toHaveCount(0);
  await expect(page.getByRole("columnheader", { name: "Address" })).toHaveCount(0);
  // Asking for the team (where bob is a member) shows his own instead,
  // and the API refuses the team's log.
  await page.goto(`/admin/audit?workspace=${workspace}`);
  await expect(page.getByRole("heading", { level: 1, name: "Audit log" })).toBeVisible();
  await expect(scope).not.toHaveValue(workspace);
  const res = await page.request.get(`/api/v1/workspaces/${workspace}/audit`);
  expect(res.status()).toBe(403);
  expect((await page.request.get("/api/v1/admin/audit")).status()).toBe(403);
});

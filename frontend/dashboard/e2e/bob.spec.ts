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

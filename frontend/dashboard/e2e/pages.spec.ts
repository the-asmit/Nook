import { app, stateOf, workspace } from "./env";
import { checkAccessibility, expect, screenshot, settle, test } from "./fixtures";

const everyPage = [
  `/w/${workspace}`,
  ...["", "/deployments", "/logs", "/environment", "/access", "/database", "/settings"].map(
    (tab) => `/w/${workspace}/apps/${app}${tab}`,
  ),
  ...["databases", "members", "settings"].map((p) => `/w/${workspace}/${p}`),
  "/account",
  ...["", "/nodes", "/join-tokens", "/users", "/audit", "/quotas", "/database"].map((p) => `/admin${p}`),
];

test.use({ storageState: stateOf("alice") });

test("the command palette opens with Ctrl+K and jumps to an app", async ({ page }) => {
  await page.goto(`/w/${workspace}`);
  await expect(page.getByRole("heading", { name: "Apps" })).toBeVisible();
  await page.keyboard.press("Control+K");
  const input = page.getByRole("combobox", { name: "Search apps, pages and actions" });
  await expect(input).toBeFocused();
  await input.fill(app);
  await expect(page.getByRole("option", { name: app, exact: true })).toHaveAttribute("aria-selected", "true");
  await checkAccessibility(page);
  await screenshot(page, "command-palette");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/w/${workspace}/apps/${app}$`));
  // The search button in the top bar opens it too; Escape closes it.
  await page.getByRole("button", { name: "Search" }).click();
  await page.getByRole("combobox").fill("quotas");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Quotas" })).toBeVisible();
  await page.keyboard.press("Control+K");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("combobox")).toHaveCount(0);
});

test("members: invite someone and revoke the invitation", async ({ page }) => {
  await page.goto(`/w/${workspace}/members`);
  const members = page.getByRole("table", { name: "Members" });
  await expect(members.getByRole("row", { name: /bob@partner\.test/ })).toBeVisible();
  await page.getByRole("button", { name: "Invite someone" }).click();
  const dialog = page.getByRole("dialog", { name: /Invite someone/ });
  await dialog.getByLabel("Email").fill("carol@partner.test");
  await dialog.getByLabel("Role").selectOption("admin");
  await dialog.getByRole("button", { name: "Send invitation" }).click();
  const invitations = page.getByRole("table", { name: "Open invitations" });
  await expect(invitations.getByRole("row", { name: /carol@partner\.test.*Admin/ })).toBeVisible();
  await checkAccessibility(page);
  await screenshot(page, "members");
  await invitations.getByRole("button", { name: "Revoke the invitation for carol@partner.test" }).click();
  await expect(page.getByText("No open invitations")).toBeVisible();
});

test("workspace settings show the details and guard deletion", async ({ page }) => {
  await page.goto(`/w/${workspace}/settings`);
  await expect(page.getByText("You are an owner of Playwright Team")).toBeVisible();
  await expect(page.getByRole("link", { name: "2 members" })).toBeVisible();
  await page.getByRole("button", { name: "Delete workspace" }).click();
  const dialog = page.getByRole("dialog", { name: "Delete Playwright Team?" });
  await expect(dialog.getByRole("button", { name: "Delete workspace" })).toBeDisabled();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await checkAccessibility(page);
  await screenshot(page, "workspace-settings");
});

test("databases: an empty workspace explains how to add one", async ({ page }) => {
  await page.goto(`/w/${workspace}/databases`);
  await expect(page.getByText("No app has a database yet")).toBeVisible();
  await expect(page.getByText(`nook db create <app> --workspace ${workspace}`)).toBeVisible();
  await checkAccessibility(page);
});

test("admin overview: nodes, apps and memory at a glance", async ({ page }) => {
  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
  await expect(page.getByText("All 1 node ready")).toBeVisible();
  await expect(page.getByRole("img", { name: /^.+ of .+ reserved$/ })).toBeVisible();
  await expect(page.getByText(/became ready/).first()).toBeVisible();
  await checkAccessibility(page);
  await screenshot(page, "admin-overview");
});

test("audit log: every workspace's changes, newest first, narrowed by app, action and workspace", async ({
  page,
}) => {
  await page.goto("/admin/audit");
  await expect(page.getByRole("heading", { level: 1, name: "Audit log" })).toBeVisible();
  const table = page.getByRole("table", { name: "Audit log" });
  await expect(table.getByRole("columnheader", { name: "Workspace" })).toBeVisible();
  await expect(table.getByRole("columnheader", { name: "Address" })).toBeVisible();
  await expect(table.getByText("App created").first()).toBeVisible();

  // The app filter applies on Enter and keeps only that app's entries.
  await page.getByLabel("App").fill(app);
  await page.getByLabel("App").press("Enter");
  await expect(page).toHaveURL(new RegExp(`[?&]app=${app}`));
  await expect(table.getByText("App created")).toHaveCount(1);
  for (const cell of await table.locator("tbody tr td:nth-child(4)").all())
    await expect(cell).toHaveText(app);

  // One action, then an area.
  await page.getByLabel("Action").selectOption("app.create");
  await expect(table.locator("tbody tr")).toHaveCount(1);
  await page.getByLabel("Action").selectOption("deployment");
  for (const code of await table.locator("tbody tr td:nth-child(3) .font-mono").all())
    await expect(code).toHaveText(/^deployment\./);

  // Nothing matches: the empty state offers to clear the filters.
  await page.getByLabel("Person").fill("nobody@nook.test");
  await page.getByLabel("Person").press("Enter");
  await expect(page.getByText("Nothing matches these filters")).toBeVisible();
  await page.getByRole("button", { name: "Clear the filters" }).click();
  await expect(table.getByText("App created").first()).toBeVisible();

  // One workspace: its column goes, the addresses stay.
  await page.getByLabel("Workspace").fill(workspace);
  await page.getByLabel("Workspace").press("Enter");
  await expect(table.getByRole("columnheader", { name: "Workspace" })).toHaveCount(0);
  await expect(table.getByRole("columnheader", { name: "Address" })).toBeVisible();
  await checkAccessibility(page);
  await screenshot(page, "audit-log");
});

test("quotas: every workspace's usage, edited in place", async ({ page }) => {
  await page.goto("/admin/quotas");
  const row = page.getByRole("row", { name: /Playwright Team/ });
  await expect(row.getByRole("meter", { name: "Apps of Playwright Team" })).toBeVisible();
  await row.getByRole("button", { name: "Edit the quota of Playwright Team" }).click();
  await row.getByLabel("Apps limit of Playwright Team").fill("7");
  await row.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Quota of Playwright Team saved")).toBeVisible();
  await expect(row.getByText("of 7")).toBeVisible();
  await expect(row.getByText("Custom")).toBeVisible();
  await checkAccessibility(page);
  await screenshot(page, "quotas");
});

test("the palette acts on the app on screen, and has no theme or sign-out", async ({ page }) => {
  await page.goto(`/w/${workspace}/apps/${app}`);
  await expect(page.getByRole("heading", { level: 1, name: app })).toBeVisible();
  await page.keyboard.press("Control+K");
  await expect(page.getByRole("option", { name: `Open ${app}` })).toBeVisible();
  const input = page.getByRole("combobox");
  for (const gone of ["theme", "sign out", "documentation"]) {
    await input.fill(gone);
    await expect(page.getByText(`Nothing matches "${gone}"`)).toBeVisible();
  }
  await input.fill(`stop ${app}`);
  await page.keyboard.press("Enter");
  const stop = page.getByRole("dialog", { name: `Stop ${app}?` });
  await expect(stop).toBeVisible();
  await stop.getByRole("button", { name: "Cancel" }).click();
  await expect(stop).toHaveCount(0);
  await page.keyboard.press("Control+K");
  await input.fill("invite");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: /Invite someone/ })).toBeVisible();
  // Back closes a dialog that a command opened.
  await page.goBack();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("the account menu switches the theme, and sign out is a button beside it", async ({ page }) => {
  await page.goto(`/w/${workspace}`);
  const button = page.getByRole("button", { name: /^Account/ });
  await button.click();
  const menu = page.getByRole("menu", { name: "Account" });
  await expect(menu.getByText("Sign out")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  await menu.getByRole("menuitemradio", { name: "Dark" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(menu.getByRole("menuitemradio", { name: "Dark" })).toBeChecked();
  await settle(page);
  await checkAccessibility(page);
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await button.click();
  await menu.getByRole("menuitemradio", { name: "System" }).click();
  await expect(page.locator("html")).not.toHaveAttribute("data-theme");
  await screenshot(page, "account-menu");
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(button).toBeFocused();
  await expect(page.getByRole("link", { name: /Documentation/ })).toHaveCount(0);
});

test("the version is in the account menu, not in the sidebar", async ({ page }) => {
  await page.goto(`/w/${workspace}`);
  await expect(page.getByRole("navigation").getByText(/^Nook /)).toHaveCount(0);
  await page.getByRole("button", { name: /^Account/ }).click();
  // The suite's server is built from the working tree, so it is a dev build.
  await expect(page.getByRole("menu", { name: "Account" }).getByText(/^dev \([0-9a-f]{7}\)$/)).toBeVisible();
});

test("row actions: more than two go into one menu, and dialogs start on their first field", async ({
  page,
}) => {
  await page.goto("/admin/nodes");
  const table = page.getByRole("table", { name: "Nodes" });
  const more = table.getByRole("button", { name: /^Actions for / }).first();
  await expect(more).toBeVisible();
  await expect(table.getByRole("button", { name: /^Remove / })).toHaveCount(0);
  expect(await more.evaluate((el) => getComputedStyle(el).cursor)).toBe("pointer");
  await more.click();
  const menu = page.getByRole("menu", { name: /^Actions for / });
  await expect(menu.getByRole("menuitem")).toHaveText(["Labels", /^(Drain|Undrain)$/, "Remove"]);
  // The menu is on the top layer: inside the window and not cut off by the table.
  const box = await menu.boundingBox();
  expect(box && box.x >= 0 && box.x + box.width <= 1440 && box.height > 80).toBe(true);
  await settle(page);
  await checkAccessibility(page);
  await screenshot(page, "row-actions-menu");
  await menu.getByRole("menuitem", { name: "Labels" }).click();
  const dialog = page.getByRole("dialog", { name: /^Labels of / });
  await expect(dialog.getByRole("textbox").first()).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
});

test("the app page explains how stopping differs from sleeping", async ({ page }) => {
  await page.goto(`/w/${workspace}/apps/${app}`);
  await page.getByRole("button", { name: "About stopping and sleeping" }).click();
  await expect(page.getByRole("note", { name: "About stopping and sleeping" })).toContainText(
    "Sleeping is automatic",
  );
});

test("inline help explains a concept in place", async ({ page }) => {
  await page.goto(`/w/${workspace}/apps/${app}/access`);
  await page.getByRole("button", { name: "About access modes" }).click();
  const note = page.getByRole("note", { name: "About access modes" });
  await expect(note).toBeVisible();
  const box = await note.boundingBox();
  expect(box && box.x >= 0 && box.x + box.width <= 1440).toBe(true);
  await checkAccessibility(page);
  await screenshot(page, "inline-help");
  await page.keyboard.press("Escape");
  await expect(note).toBeHidden();
});

test("every tooltip of the deployment strip stays inside the window", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/w/${workspace}/apps/${app}`);
  await page.getByRole("list", { name: "Recent deployments" }).getByRole("link").first().focus();
  const box = await page.getByRole("tooltip").first().boundingBox();
  expect(box && box.x >= 0 && box.x + box.width <= 390).toBe(true);
});

test("reduced motion turns every animation off", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(`/w/${workspace}/apps/${app}`);
  await page.getByRole("link", { name: "Logs", exact: true }).click();
  await page.keyboard.press("Control+K");
  await expect(page.getByRole("dialog", { name: "Command palette" })).toBeVisible();
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  await page.keyboard.press("Escape");
  await expect(page.locator("dialog")).toHaveCount(0);
});

test("nothing scrolls sideways on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const path of everyPage) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    // The skeletons are gone once the page's own data is in.
    await expect(page.locator("main [role=status][aria-label^=Loading]")).toHaveCount(0);
    const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(over, `${path} overflows by ${over}px`).toBeLessThanOrEqual(0);
  }
  await page.getByRole("button", { name: "Open navigation" }).click();
  const drawer = page.getByRole("dialog", { name: "Navigation" });
  await drawer.getByRole("link", { name: "Databases" }).click();
  await expect(drawer).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1, name: "Databases" })).toBeVisible();
});

test("every page meets WCAG AA in both themes", async ({ page }) => {
  for (const path of everyPage) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    // The skeletons are gone once the page's own data is in.
    await expect(page.locator("main [role=status][aria-label^=Loading]")).toHaveCount(0);
    // Tables grow with the page: only the log viewer scrolls on its own
    // (closed popovers are not part of the page).
    const scrollers = await page.evaluate(
      () =>
        Array.from(document.querySelectorAll("main *"))
          .filter((e) => !e.closest("[role=log]") && !e.hasAttribute("popover"))
          .filter((e) => ["auto", "scroll"].includes(getComputedStyle(e).overflowY)).length,
    );
    expect(scrollers, `${path}: elements that scroll on their own`).toBe(0);
    await checkAccessibility(page);
    await screenshot(page, `page-${path.slice(1).replace(/\W+/g, "-")}`);
  }
});

test("a device login is approved in the browser, the way nook login asks for it", async ({ page }) => {
  // What `nook login` does first: ask for a code, then poll for the token.
  const start = await page.request.post("/api/v1/auth/device", { data: { client_name: "Playwright" } });
  expect(start.ok()).toBe(true);
  const { user_code: code, device_code: deviceCode } = (await start.json()) as {
    user_code: string;
    device_code: string;
  };
  await page.goto(`/device?user_code=${encodeURIComponent(code)}`);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByRole("heading", { name: "Approve this device?" })).toBeVisible();
  await expect(page.getByText(code, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByRole("heading", { name: "Device approved" })).toBeVisible();
  const token = await page.request.post("/api/v1/auth/device/token", { data: { device_code: deviceCode } });
  expect(token.ok()).toBe(true);
  const { access_token: secret } = (await token.json()) as { access_token: string };
  expect(secret).toMatch(/^nook_pat_[a-z2-7]{52}$/);
});

test.describe("unknown pages", () => {
  // A page that loads with status 404 is reported in the console by Chrome.
  test.use({ allowedConsoleErrors: [/status of 404/] });

  test("unknown pages show the dashboard's not-found page; API paths answer JSON", async ({ page }) => {
    const res = await page.goto("/profile");
    expect(res?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "There is nothing here" })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Breadcrumb" })).toHaveText("Not found");
    await page.goto("/admin/database-server");
    await expect(page.getByRole("navigation", { name: "Breadcrumb" })).toHaveText(/Admin\s*Not found/);
    const api = await page.request.get("/api/v1/no-such-thing");
    expect(api.status()).toBe(404);
    expect(((await api.json()) as { error: { code: string } }).error.code).toBe("not_found");
  });
});

test("the only owner can neither leave nor give up the role, in the UI or the API", async ({ page }) => {
  await page.goto(`/w/${workspace}/members`);
  const leave = page.getByRole("button", { name: "Leave the workspace" });
  await expect(leave).toHaveAttribute("aria-disabled", "true");
  await leave.hover();
  await expect(page.getByRole("tooltip", { name: /at least one owner/ })).toBeVisible();
  await leave.click({ force: true });
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("combobox", { name: /Role of alice/ })).toBeDisabled();

  const me = (await (await page.request.get("/api/v1/me")).json()) as {
    csrf_token: string;
    user: { id: string };
  };
  const headers = { "X-CSRF-Token": me.csrf_token, Origin: new URL(page.url()).origin };
  const base = `/api/v1/workspaces/${workspace}/members/${me.user.id}`;
  const demote = await page.request.patch(base, { headers, data: { role: "admin" } });
  const leaveApi = await page.request.delete(base, { headers });
  expect([demote.status(), leaveApi.status()]).toEqual([409, 409]);
  await page.reload();
  await expect(page.getByRole("row", { name: /alice/ }).getByRole("combobox")).toHaveValue("owner");
});

test("a personal workspace has no danger zone", async ({ page }) => {
  const list = (await (await page.request.get("/api/v1/workspaces")).json()) as {
    items: { slug: string; personal: boolean }[];
  };
  const personal = list.items.find((w) => w.personal);
  expect(personal).toBeDefined();
  await page.goto(`/w/${personal?.slug ?? ""}/settings`);
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  await expect(page.getByText("Danger zone")).toHaveCount(0);
  await page.goto(`/w/${workspace}/settings`);
  await expect(page.getByText("Danger zone")).toBeVisible();
});

test("the header does not shift between pages that scroll and pages that do not", async ({ page }) => {
  const searchX = async () => (await page.getByRole("button", { name: "Search" }).boundingBox())?.x;
  await page.goto(`/w/${workspace}/databases`);
  await expect(page.getByRole("heading", { name: "Databases" })).toBeVisible();
  const short = await searchX();
  await page.goto("/admin");
  await expect(page.getByText("Recent events")).toBeVisible();
  expect(await searchX()).toBe(short);
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollbarGutter)).toBe(
    "stable",
  );
});

test("on a phone, a dialog opened from the navigation drawer closes the drawer", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`/w/${workspace}`);
  await page.getByRole("button", { name: "Open navigation" }).click();
  const drawer = page.getByRole("dialog", { name: "Navigation" });
  await expect(drawer).toBeVisible();
  await drawer.getByRole("button", { name: /^Workspace/ }).click();
  await page.getByRole("menuitem", { name: "Create a workspace" }).click();
  const create = page.getByRole("dialog", { name: "Create a workspace" });
  await expect(create).toBeVisible();
  await expect(drawer).toHaveCount(0);
  await expect(create.getByLabel("Name")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(create).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Open navigation" })).toBeFocused();
});

test("the run-as-root setting is shown in the app's settings, off by default", async ({ page }) => {
  await page.goto(`/w/${workspace}/apps/${app}/settings`);
  await expect(page.getByRole("heading", { name: "Run as root" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Allow root" })).toBeEnabled();
  await expect(page.getByText(/This app may run as root/)).toHaveCount(0);
});

test.describe("failing requests", () => {
  test.use({ allowedConsoleErrors: [/status of 500/] });

  test("a failing request says it is still trying before it shows the error", async ({ page }) => {
    await page.route(`**/api/v1/workspaces/${workspace}/apps/${app}/env**`, (route) =>
      route.fulfill({
        status: 500,
        contentType: "application/json",
        body: JSON.stringify({
          error: { code: "internal", message: "internal error", request_id: "E2E500" },
        }),
      }),
    );
    await page.goto(`/w/${workspace}/apps/${app}/environment`);
    const note = page.getByRole("status").getByText(/^Still trying\.\.\./);
    await expect(note).toBeVisible();
    await expect(page.getByText("E2E500")).toBeVisible();
    await expect(note).toHaveCount(0);
  });
});

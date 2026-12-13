import { stateOf, workspace } from "./env";
import { expect, test } from "./fixtures";

test.use({ storageState: stateOf("alice") });

/**
 * Visual snapshots of the key pages in both themes, compared with the
 * images committed next to this file (update them with
 * `make test-e2e-ui ARGS=--update-snapshots` after a deliberate change).
 * Whatever changes from run to run (times, addresses, generated names,
 * and counts) is masked, so the comparison sees the design,
 * not the data.
 */
const pages = [
  { name: "apps-list", path: `/w/${workspace}`, ready: "Apps" },
  { name: "workspace-settings", path: `/w/${workspace}/settings`, ready: "Settings" },
  { name: "members", path: `/w/${workspace}/members`, ready: "Members" },
  { name: "databases", path: `/w/${workspace}/databases`, ready: "Databases" },
  { name: "join-tokens", path: "/admin/join-tokens", ready: "Join tokens" },
  { name: "admin-settings", path: "/admin/settings", ready: "Sign-in settings" },
];

for (const p of pages) {
  for (const colorScheme of ["light", "dark"] as const) {
    test(`${p.name} looks as designed in the ${colorScheme} theme`, async ({ page }) => {
      await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
      await page.goto(p.path);
      await expect(page.getByRole("heading", { level: 1, name: p.ready })).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      await expect(page).toHaveScreenshot(`${p.name}-${colorScheme}.png`, {
        fullPage: true,
        mask: [
          page.locator("time"),
          page.locator("main code"),
          page.locator("main .font-mono"),
          page.locator("main a[target=_blank]"),
          page.locator("main [role=group] .tabular-nums"),
        ],
      });
    });
  }
}

// The sign-in page as a signed-out visitor sees it (a signed-in browser is
// sent on to the dashboard).
test.describe("signed out", () => {
  test.use({ storageState: { cookies: [], origins: [] } });
  for (const colorScheme of ["light", "dark"] as const) {
    test(`signin looks as designed in the ${colorScheme} theme`, async ({ page }) => {
      await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
      await page.goto("/signin");
      await expect(page.getByRole("heading", { level: 1, name: "Sign in to Nook" })).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      await expect(page).toHaveScreenshot(`signin-${colorScheme}.png`, { fullPage: true });
    });
  }
});

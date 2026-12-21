import { expect, test } from "@playwright/test";

/*
 * The docs and the install page fit every width in both themes: nothing
 * makes the page wider than the screen (code and tables scroll in their own
 * boxes), and nothing in the sidebar or the contents wraps out of its box.
 * Search finds a section and opens it.
 */

const pages = [
  "/docs/",
  "/docs/installation/",
  "/docs/quickstart/",
  "/docs/concepts/workspaces/",
  "/docs/concepts/apps/",
  "/docs/concepts/access/",
  "/docs/concepts/sleep-and-wake/",
  "/docs/concepts/deployments/",
  "/docs/concepts/databases/",
  "/docs/concepts/failover/",
  "/docs/sign-in/",
  "/docs/security/",
  "/docs/troubleshooting/",
  "/docs/faq/",
  "/docs/heroku-alternative/",
  "/docs/reference/configuration/",
  "/docs/reference/cli/",
  "/install/",
  "/404.html",
];

for (const width of [1440, 1280, 1024, 390]) {
  for (const theme of ["light", "dark"] as const) {
    test(`docs fit at ${String(width)}px, ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.emulateMedia({ colorScheme: theme });
      const problems: string[] = [];
      for (const path of pages) {
        await page.goto(path);
        const found = await page.evaluate(() => {
          const out: string[] = [];
          const extra = document.documentElement.scrollWidth - window.innerWidth;
          if (extra > 0) out.push(`the page is ${String(extra)}px wider than the screen`);
          for (const el of document.querySelectorAll(
            ".site-search-button > span, .site-kbd, .site-docs-menu-button",
          )) {
            if (
              el.getClientRects().length > 0 &&
              el.scrollWidth > el.clientWidth + 1 &&
              getComputedStyle(el).textOverflow !== "ellipsis"
            )
              out.push(`"${el.textContent.trim()}" spills out of its box`);
          }
          return out;
        });
        problems.push(...found.map((f) => `${path}: ${f}`));
      }
      expect(problems).toEqual([]);
    });
  }
}

test("an unknown address answers 404 with a page that leads on", async ({ page }) => {
  const response = await page.goto("/no-such-page/");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("There is no page here");
  await page.getByRole("main").getByRole("link", { name: "Read the docs" }).click();
  await expect(page).toHaveURL(/\/docs\/$/);
});

test("search opens the section it finds", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/docs/");
  await page.keyboard.press("Control+k");
  await page.getByRole("combobox", { name: "Search the docs" }).fill("root image");
  await expect(page.getByRole("option").first()).toContainText("The image runs as root");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/docs\/troubleshooting\/#the-image-runs-as-root$/);
});

import { expect, type Page, test } from "@playwright/test";

/*
 * The stored theme is on the page before it first paints, on every page in
 * the sitemap, whichever theme the system prefers; and no open page keeps a
 * stale theme: another tab's switch and a back/forward restore apply the
 * stored one again.
 */

const key = "nook-site-theme";

/** Every page the site publishes, as paths. */
async function sitemapPaths(page: Page): Promise<string[]> {
  const index = await (await page.request.get("/sitemap-index.xml")).text();
  const paths: string[] = [];
  for (const [, map] of index.matchAll(/<loc>([^<]+)<\/loc>/g)) {
    const xml = await (await page.request.get(new URL(map ?? "").pathname)).text();
    for (const [, loc] of xml.matchAll(/<loc>([^<]+)<\/loc>/g)) paths.push(new URL(loc ?? "").pathname);
  }
  return paths;
}

/** Stores a theme choice the way the switch does. */
async function choose(page: Page, theme: "light" | "dark", announce = false) {
  await page.evaluate(
    ([k, v, restore]) => {
      // eslint-disable-next-line no-restricted-globals -- the theme choice only, no user data.
      localStorage.setItem(k, v);
      // What the browser does on a back/forward restore: the page's scripts
      // do not run again, only pageshow fires (persisted).
      if (restore) window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
    },
    [key, theme, announce] as const,
  );
}

const themeAtBody = () => (window as unknown as { themeAtBody?: string }).themeAtBody;

for (const [stored, system] of [
  ["light", "dark"],
  ["dark", "light"],
] as const) {
  test(`a stored ${stored} theme is there before first paint on a ${system} system`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: system });
    // Records data-theme at the moment <body> is created: before anything
    // of the page can be painted.
    await page.addInitScript(() => {
      new MutationObserver((_, observer) => {
        if (!(document.body as HTMLElement | null)) return;
        (window as unknown as { themeAtBody?: string }).themeAtBody =
          document.documentElement.dataset["theme"] ?? "none";
        observer.disconnect();
      }).observe(document, { childList: true, subtree: true });
    });
    const paths = await sitemapPaths(page);
    expect(paths.length).toBeGreaterThan(10);
    await page.goto("/");
    await choose(page, stored);
    for (const path of paths) {
      await page.goto(path);
      expect(await page.evaluate(themeAtBody), path).toBe(stored);
    }
  });
}

test("a switch in one tab reaches the others", async ({ context }) => {
  const first = await context.newPage();
  const second = await context.newPage();
  await first.goto("/");
  await choose(first, "light");
  await second.goto("/docs/");
  await expect(second.locator("html")).toHaveAttribute("data-theme", "light");
  await first.reload();
  await first.locator("[data-theme-toggle]").click();
  await expect(first.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(second.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(second.locator("[data-theme-toggle]")).toHaveAttribute("aria-label", "Switch to light");
});

test("a page restored from the back/forward cache takes the stored theme", async ({ page }) => {
  await page.goto("/docs/");
  await choose(page, "light");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  // The choice changed while the page was away, then it is restored.
  await choose(page, "dark", true);
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.locator("[data-theme-toggle]")).toHaveAttribute("aria-label", "Switch to light");
});

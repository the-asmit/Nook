import { mkdirSync } from "node:fs";
import { join } from "node:path";

import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test as base } from "@playwright/test";

/**
 * Every test fails on a console error, which is also how Chrome reports a
 * Content-Security-Policy violation (an inline script or style, say).
 */
export const test = base.extend<{ consoleErrors: string[]; allowedConsoleErrors: RegExp[] }>({
  /** Console errors a test expects, such as Chrome's line for a page that loads as a 404. */
  allowedConsoleErrors: [[], { option: true }],
  consoleErrors: [
    async ({ page, allowedConsoleErrors }, use) => {
      const errors: string[] = [];
      page.on("console", (m) => {
        if (m.type() !== "error") return;
        // The Database tab asks for a database that may not exist (a 404
        // the page explains), and Chrome aborts requests when Docker adds
        // a network to the machine (the client retries).
        const noDatabase = m.text().includes("404") && m.location().url.endsWith("/database");
        const allowed = allowedConsoleErrors.some((re) => re.test(m.text()));
        if (!noDatabase && !allowed && !m.text().includes("ERR_NETWORK_CHANGED")) errors.push(m.text());
      });
      page.on("pageerror", (e) => errors.push(e.message));
      await use(errors);
      expect(errors, "console errors (including CSP violations)").toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

/**
 * Waits until every animation that ends has ended (skeletons breathe until
 * their data arrives), so checks and screenshots see the final state.
 */
export async function settle(page: Page) {
  await page.evaluate(() =>
    Promise.allSettled(
      document
        .getAnimations()
        .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
        .map((a) => a.finished),
    ),
  );
}

/**
 * Switches the color scheme and waits until color transitions have settled,
 * so contrast checks and screenshots see the final colors.
 */
async function switchColorScheme(page: Page, colorScheme: "light" | "dark") {
  await page.emulateMedia({ colorScheme });
  await settle(page);
}

/** Checks WCAG 2.1 A and AA rules (contrast included) in light and dark mode. */
export async function checkAccessibility(page: Page) {
  for (const colorScheme of ["light", "dark"] as const) {
    await switchColorScheme(page, colorScheme);
    const results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(
      results.violations.map(
        (v) => `${colorScheme}: ${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
      ),
    ).toEqual([]);
  }
  await switchColorScheme(page, "light");
}

/** With NOOK_E2E_SCREENSHOTS=<dir>, saves the page in light and dark mode. */
export async function screenshot(page: Page, name: string) {
  const dir = process.env["NOOK_E2E_SCREENSHOTS"];
  if (!dir) return;
  mkdirSync(dir, { recursive: true });
  for (const colorScheme of ["light", "dark"] as const) {
    await switchColorScheme(page, colorScheme);
    await page.screenshot({
      path: join(dir, `${name}-${colorScheme}.png`),
      fullPage: true,
      animations: "disabled",
    });
  }
  await switchColorScheme(page, "light");
}

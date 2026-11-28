import { mkdirSync } from "node:fs";
import { join } from "node:path";

import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test as base } from "@playwright/test";

/**
 * Every test fails on a console error, which is also how Chrome reports a
 * Content-Security-Policy violation (an inline script or style, say).
 */
export const test = base.extend<{ consoleErrors: string[] }>({
  consoleErrors: [
    async ({ page }, use) => {
      const errors: string[] = [];
      page.on("console", (m) => {
        if (m.type() === "error") errors.push(m.text());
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
 * Switches the color scheme and waits until color transitions have settled,
 * so contrast checks and screenshots see the final colors.
 */
async function switchColorScheme(page: Page, colorScheme: "light" | "dark") {
  await page.emulateMedia({ colorScheme });
  await page.evaluate(() => Promise.allSettled(document.getAnimations().map((a) => a.finished)));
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

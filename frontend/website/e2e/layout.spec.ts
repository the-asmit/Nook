import { expect, type Page, test } from "@playwright/test";

/*
 * Nothing inside the home page's pictures may spill out of its box, be cut
 * off, or wrap inside a button, at any width, in either theme, in the still
 * pictures or at any moment of their animations; and the dashboard window
 * behind each feature's panel never shows text the panel cuts through.
 */

/** Checks the page as it stands; returns what is wrong, one line each. */
function inspect(): string[] {
  const problems: string[] = [];
  const name = (el: Element) =>
    `${el.tagName.toLowerCase()}${el.getAttribute("data-part") ? `[${el.getAttribute("data-part")}]` : ""} "${el.textContent.trim().slice(0, 40)}"`;
  const shown = (el: Element) =>
    el.getClientRects().length > 0 &&
    !el.closest(".is-hidden, .sr-only, svg, [hidden]") &&
    getComputedStyle(el).visibility !== "hidden";
  const ownText = (el: Element) =>
    Array.from(el.childNodes).some(
      (n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? "").trim() !== "",
    );
  const inside = (a: DOMRect, b: DOMRect) =>
    a.left >= b.left - 2 && a.right <= b.right + 2 && a.top >= b.top - 2 && a.bottom <= b.bottom + 2;

  // Panels whose edges clip what they hold, and the hero's floating pieces.
  const boxes = document.querySelectorAll(
    ".site-fragment, .site-card-art, .site-hero-card, .site-hero-toast > *, .site-hero-menu",
  );
  // Everything that can overflow: the panels and the hero's dashboard.
  const scopes = [...boxes, ...document.querySelectorAll(".site-dash")];
  for (const scope of scopes) {
    if (!shown(scope)) continue;
    const box = scope.getBoundingClientRect();
    const clips = !scope.matches(".site-dash");
    for (const el of [scope, ...scope.querySelectorAll("*")]) {
      if (!shown(el)) continue;
      const style = getComputedStyle(el);
      const truncates = style.textOverflow === "ellipsis";
      const text = ownText(el);
      // Text wider than its own box (a deliberate ellipsis is fine).
      if (text && el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1 && !truncates)
        problems.push(`spills out of its box: ${name(el)} (${el.scrollWidth} > ${el.clientWidth})`);
      // Text that runs past its table cell into the next column.
      const cell = text ? el.closest("td, th") : null;
      if (cell && cell !== el && !inside(el.getBoundingClientRect(), cell.getBoundingClientRect()))
        problems.push(`runs out of its table cell: ${name(el)}`);
      if (clips && text && !inside(el.getBoundingClientRect(), box))
        problems.push(`cut off by the panel's edge: ${name(el)}`);
      if (el.matches(".site-fake-button, button, [data-part='go-actions']") && el.getClientRects().length > 1)
        problems.push(`wraps inside a button: ${name(el)}`);
      if (el.matches(".site-fake-button")) {
        const range = document.createRange();
        range.selectNodeContents(el);
        const lines = new Set(Array.from(range.getClientRects(), (r) => Math.round(r.top)));
        if (lines.size > 1) problems.push(`wraps inside a button: ${name(el)}`);
      }
    }
  }
  // The dashboard window behind a panel: no text where the panel lies.
  for (const layered of document.querySelectorAll(".site-layered")) {
    // The scene itself, not the space above it where the breadcrumb shows.
    const front = layered.querySelector(".site-layered-front > *")?.getBoundingClientRect();
    if (!front) continue;
    for (const el of layered.querySelectorAll(".site-desk *")) {
      if (!shown(el) || !ownText(el)) continue;
      const r = el.getBoundingClientRect();
      const overlaps =
        r.right > front.left && r.left < front.right && r.bottom > front.top && r.top < front.bottom;
      if (overlaps) problems.push(`cut through by the panel in front: ${name(el)}`);
    }
  }
  return problems;
}

async function check(page: Page, when: string) {
  const problems = await page.evaluate(inspect);
  expect(problems, `${when}:\n${problems.join("\n")}`).toEqual([]);
}

const scenes = ["deploy", "sleep", "access", "failover", "backups", "rollback"];

for (const width of [1440, 1280, 1024, 390]) {
  for (const theme of ["light", "dark"] as const) {
    test.describe(`${width}px, ${theme}`, () => {
      test.use({ viewport: { width, height: 900 }, colorScheme: theme });

      test("the still pictures fit", async ({ page }) => {
        await page.emulateMedia({ reducedMotion: "reduce" });
        await page.goto("/");
        await page.evaluate(() => document.fonts.ready);
        await check(page, "still");
      });

      test("every moment of the scenes fits", async ({ page }) => {
        await page.goto("/");
        await page.evaluate(() => document.fonts.ready);
        for (const scene of scenes) {
          await page.locator(`[data-scene="${scene}"]`).evaluate((el) => {
            el.scrollIntoView({ block: "center" });
          });
          // Scenes run under five seconds; look every 250 ms.
          for (let t = 0; t <= 5000; t += 250) {
            await check(page, `${scene} at ${t} ms`);
            await page.waitForTimeout(250);
          }
        }
      });

      test("every moment of the hero's loop fits", async ({ page }) => {
        await page.goto("/");
        await page.evaluate(() => document.fonts.ready);
        // One pass: the deploy, the menu and toast, the wake and the sleep.
        for (let t = 0; t <= 27_000; t += 500) {
          await check(page, `hero at ${t} ms`);
          await page.waitForTimeout(500);
        }
      });
    });
  }
}

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { expect, type Page, test } from "@playwright/test";

import { sitemapPaths } from "./pages";

/*
 * The site works under the response headers in public/_headers. Only
 * Cloudflare Pages reads that file, so the tests put its headers on the
 * preview's answers themselves, and add the Web Analytics script the way
 * Cloudflare does. That script is a stand-in served here (no internet):
 * what matters is that the policy lets it load and report.
 */

const analytics = "https://static.cloudflareinsights.com/beacon.min.js";
const beacon = "https://cloudflareinsights.com/cdn-cgi/rum";

/** The headers _headers sets on every address. */
function siteHeaders(): Record<string, string> {
  const file = readFileSync(fileURLToPath(new URL("../public/_headers", import.meta.url)), "utf8");
  const headers: Record<string, string> = {};
  let every = false;
  for (const line of file.split("\n")) {
    if (line.startsWith("#") || line.trim() === "") continue;
    if (!/^\s/.test(line)) every = line.trim() === "/*";
    else if (every) {
      const at = line.indexOf(":");
      headers[line.slice(0, at).trim().toLowerCase()] = line.slice(at + 1).trim();
    }
  }
  return headers;
}

/** Serves the site as Cloudflare does; returns what the console says and the reports sent. */
async function asPublished(page: Page) {
  const messages: string[] = [];
  const reports: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error" || m.type() === "warning") messages.push(`${page.url()}: ${m.text()}`);
  });
  page.on("pageerror", (e) => messages.push(`${page.url()}: ${e.message}`));
  await page.route("http://127.0.0.1:4321/**", async (route) => {
    const response = await route.fetch();
    const headers = { ...response.headers(), ...siteHeaders() };
    if (!headers["content-type"]?.startsWith("text/html")) return route.fulfill({ response, headers });
    const script = `<script type="module" src="${analytics}" crossorigin="anonymous"></script></body>`;
    return route.fulfill({ response, headers, body: (await response.text()).replace("</body>", script) });
  });
  await page.route(analytics, (route) =>
    route.fulfill({
      contentType: "text/javascript",
      headers: { "access-control-allow-origin": "*" },
      body: `await fetch("${beacon}", { method: "POST", body: "{}" }); document.documentElement.dataset.reported = "";`,
    }),
  );
  await page.route(beacon, (route) => {
    reports.push(page.url());
    return route.fulfill({ status: 204, headers: { "access-control-allow-origin": "*" } });
  });
  return { messages, reports };
}

test("every page gets the security headers", () => {
  const headers = siteHeaders();
  expect(headers).toMatchObject({
    "x-content-type-options": "nosniff",
    "x-frame-options": "DENY",
    "referrer-policy": "strict-origin-when-cross-origin",
  });
  expect(headers["strict-transport-security"]).toMatch(/^max-age=\d{8,}/);
  expect(headers["permissions-policy"]).toContain("camera=()");
  expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(headers["content-security-policy"]).not.toContain("unsafe-");
});

test("no page logs anything under the headers, and analytics can report", async ({ page }) => {
  const paths = [...(await sitemapPaths(page)), "/404.html"];
  const { messages, reports } = await asPublished(page);
  for (const path of paths) {
    await page.goto(path);
    await page.waitForSelector("html[data-reported]");
  }
  expect(messages).toEqual([]);
  expect(reports).toHaveLength(paths.length);
});

test("search, copying and the theme work under the headers", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  const { messages } = await asPublished(page);
  await page.goto("/docs/quickstart/");
  await page.getByRole("button", { name: "Copy the code" }).first().click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("install.sh");
  await page.getByRole("banner").getByRole("button").first().click();
  await expect(page.locator("html[data-theme]")).toHaveCount(1);
  await page.keyboard.press("Control+k");
  await page.getByRole("combobox", { name: "Search the docs" }).fill("root image");
  await expect(page.getByRole("option").first()).toContainText("The image runs as root");
  expect(messages).toEqual([]);
});

test("the policy stops a script that is not the site's", async ({ page }) => {
  await asPublished(page);
  await page.goto("/");
  const blocked = await page.evaluate(
    () =>
      new Promise<string>((resolve) => {
        document.addEventListener("securitypolicyviolation", (e) => {
          resolve(e.effectiveDirective);
        });
        const script = document.createElement("script");
        script.textContent = "document.title = 'injected'";
        document.head.append(script);
      }),
  );
  expect(blocked).toBe("script-src-elem");
  await expect(page).not.toHaveTitle("injected");
});

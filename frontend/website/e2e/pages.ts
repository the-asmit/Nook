import type { Page } from "@playwright/test";

/** Every page the site publishes, as paths, from its sitemap. */
export async function sitemapPaths(page: Page): Promise<string[]> {
  const index = await (await page.request.get("/sitemap-index.xml")).text();
  const paths: string[] = [];
  for (const [, map] of index.matchAll(/<loc>([^<]+)<\/loc>/g)) {
    const xml = await (await page.request.get(new URL(map ?? "").pathname)).text();
    for (const [, loc] of xml.matchAll(/<loc>([^<]+)<\/loc>/g)) paths.push(new URL(loc ?? "").pathname);
  }
  return paths;
}

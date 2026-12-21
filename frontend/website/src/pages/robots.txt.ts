import type { APIRoute } from "astro";

import { siteURL } from "../../site.config.mjs";

/** Everything may be crawled; the sitemap lists the pages. */
export const GET: APIRoute = () =>
  new Response(`User-agent: *\nAllow: /\n\nSitemap: ${siteURL}/sitemap-index.xml\n`, {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });

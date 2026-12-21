import { satteri } from "@astrojs/markdown-satteri";
import react from "@astrojs/react";
import sitemap from "@astrojs/sitemap";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "astro/config";

import { siteURL } from "./site.config.mjs";
import { docsPlugin } from "./src/lib/markdown-docs.mjs";

// A fully static site (no server): `npm run build` writes dist/. React
// renders the design system's components to plain HTML at build time;
// nothing is hydrated. Styles and scripts are separate files (no inline
// code; the pages' JSON-LD is data, which such a policy does not block), so the site can run under a strict Content-Security-Policy; for
// the same reason code blocks are not highlighted (the highlighters write
// inline styles).
export default defineConfig({
  site: siteURL,
  output: "static",
  trailingSlash: "always",
  integrations: [react(), sitemap()],
  build: { inlineStylesheets: "never", format: "directory" },
  markdown: { syntaxHighlight: false, processor: satteri({ hastPlugins: [docsPlugin] }) },
  server: { port: 4321, host: "127.0.0.1" },
  vite: {
    plugins: [tailwindcss()],
    // install.sh is part of the repository, outside the npm workspaces.
    server: { strictPort: true, fs: { allow: ["../..", "../../../deploy/install"] } },
    build: { assetsInlineLimit: 0 },
  },
});

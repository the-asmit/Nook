import react from "@astrojs/react";
import sitemap from "@astrojs/sitemap";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "astro/config";

import { siteURL } from "./site.config.mjs";

// A fully static site (no server): `npm run build` writes dist/. React
// renders the design system's components to plain HTML at build time;
// nothing is hydrated. Styles and scripts are separate files (no inline
// code), so the site can run under a strict Content-Security-Policy.
export default defineConfig({
  site: siteURL,
  output: "static",
  trailingSlash: "always",
  integrations: [react(), sitemap()],
  build: { inlineStylesheets: "never", format: "directory" },
  server: { port: 4321, host: "127.0.0.1" },
  vite: {
    plugins: [tailwindcss()],
    server: { strictPort: true },
    build: { assetsInlineLimit: 0 },
  },
});

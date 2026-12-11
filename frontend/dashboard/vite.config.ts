/// <reference types="vitest/config" />
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// `npm run dev` proxies the API and the server-rendered pages to a local
// nook-server. Its CSRF check compares Origin with its own public URL, so
// the proxy presents that origin; the session cookie is shared because
// cookies are not scoped by port.
const server = process.env["NOOK_DEV_SERVER"] ?? "http://localhost:3002";
const proxied = ["/api", "/auth", "/signin", "/signed-out", "/device", "/assets"];

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    // nook-server embeds this directory (internal/server/ui).
    outDir: "../../internal/server/ui/bundle/dist",
    emptyOutDir: true,
    // Served under /static/ with a one-year immutable cache.
    assetsDir: "static",
    // The CSP allows no data: URLs, so nothing is inlined.
    assetsInlineLimit: 0,
    sourcemap: false,
  },
  server: {
    port: 5173,
    strictPort: true,
    proxy: Object.fromEntries(
      proxied.map((prefix) => [
        prefix,
        {
          target: server,
          configure: (proxy) => {
            proxy.on("proxyReq", (req) => {
              if (req.getHeader("origin")) req.setHeader("origin", server);
            });
          },
        },
      ]),
    ),
  },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.test.{ts,tsx}"],
    restoreMocks: true,
  },
});

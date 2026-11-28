import { defineConfig, devices } from "@playwright/test";

// The dashboard's end-to-end tests run against the real development stack
// (make dev-up, run-server, run-agent, run-gateway) with Dex; see e2e/README.md.
const baseURL = process.env["NOOK_E2E_URL"] ?? "http://localhost:8080";

export default defineConfig({
  testDir: "./e2e",
  // The tests share one workspace and app, and change them in order.
  fullyParallel: false,
  workers: 1,
  timeout: 180_000,
  expect: { timeout: 20_000 },
  retries: 0,
  forbidOnly: Boolean(process.env["CI"]),
  reporter: [["list"], ["html", { open: "never" }]],
  globalSetup: "./e2e/global-setup.ts",
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
  ],
});

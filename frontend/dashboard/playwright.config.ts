import { defineConfig, devices } from "@playwright/test";

import { baseURL } from "./e2e/env";

// The dashboard's end-to-end tests run against an installation of their own
// (e2e/stack.sh: a control plane, agent and gateway built from this checkout
// on a fresh database), next to the development stack's services and Dex;
// see e2e/README.md.

export default defineConfig({
  testDir: "./e2e",
  // The tests share one workspace and app, and change them in order.
  fullyParallel: false,
  workers: 1,
  timeout: 180_000,
  retries: 0,
  // Fonts are self-hosted and animations end at once, so small rendering
  // differences between machines are all a snapshot should tolerate.
  expect: {
    timeout: 20_000,
    toHaveScreenshot: { maxDiffPixelRatio: 0.01, animations: "disabled", caret: "hide" },
  },
  forbidOnly: Boolean(process.env["CI"]),
  reporter: [["list"], ["html", { open: "never" }]],
  globalSetup: "./e2e/global-setup.ts",
  globalTeardown: "./e2e/global-teardown.ts",
  use: {
    baseURL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
  ],
});

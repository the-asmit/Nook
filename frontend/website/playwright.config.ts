import { defineConfig, devices } from "@playwright/test";

// The website's layout tests run against its static build, served by
// `astro preview` (build first: `npm run build -w @nook/website`).
export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  timeout: 240_000,
  retries: 0,
  forbidOnly: Boolean(process.env["CI"]),
  reporter: [["list"]],
  use: { baseURL: "http://127.0.0.1:4321", trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: "npm run preview",
    url: "http://127.0.0.1:4321",
    reuseExistingServer: !process.env["CI"],
    timeout: 60_000,
  },
});

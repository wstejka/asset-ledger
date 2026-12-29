import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

if (existsSync(".env")) process.loadEnvFile(".env");

// Astro preview defaults to 4321. Use E2E_PORT for a separate local preview.
const PORT = Number(process.env.E2E_PORT ?? 4321);
if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  throw new Error("E2E_PORT must be a port number between 1 and 65535.");
}
const baseURL = `http://localhost:${PORT}`;
const signedIn = { ...devices["Desktop Chrome"], storageState: "playwright/.auth/user.json" };
const portfolioTests = "**/portfolio-*.spec.ts";

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: [["html", { open: "never" }]],
  use: {
    baseURL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "setup", testMatch: /\.setup\.ts$/ },
    { name: "chromium", testIgnore: portfolioTests, use: signedIn, dependencies: ["setup"] },
    // The total belongs to the whole account, even when each purchase has a unique ID.
    { name: "portfolio", testMatch: portfolioTests, workers: 1, use: signedIn, dependencies: ["setup"] },
  ],
  webServer: {
    command: `npm run build && npm run preview -- --port ${PORT}`,
    url: baseURL,
    // Port 4322 is also used by test:purchases:local. Never reuse its server.
    reuseExistingServer: false,
    timeout: 180_000,
    // Keep Astro 7 in the foreground so Playwright can stop it after the run.
    env: { ASTRO_PREVIEW_BACKGROUND: "1" },
  },
});

import { defineConfig, devices } from "@playwright/test";
import shared from "./playwright.config";

export default defineConfig({
  ...shared,
  testIgnore: [],
  testMatch: "**/collabs.spec.ts",
  workers: 2,
  use: { ...shared.use, baseURL: "http://127.0.0.1:3004", trace: "off", screenshot: "off", video: "off", serviceWorkers: "block" },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
  ],
  webServer: {
    command: "npm run dev -- --port 3004", url: "http://127.0.0.1:3004", reuseExistingServer: false, timeout: 120_000,
    env: { VITE_SUPABASE_URL: "https://collabs-test.invalid", VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test_only" },
  },
});

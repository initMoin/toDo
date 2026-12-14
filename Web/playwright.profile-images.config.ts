import { defineConfig, devices } from "@playwright/test";
import shared from "./playwright.config";

export default defineConfig({
  ...shared,
  testIgnore: [],
  testMatch: "**/profile-images.spec.ts",
  use: { ...shared.use, baseURL: "http://127.0.0.1:3001" },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
  ],
  webServer: {
    command: "npm run dev -- --port 3001",
    url: "http://127.0.0.1:3001",
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      VITE_SUPABASE_URL: "https://profile-storage-test.invalid",
      VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test_only",
    },
  },
});

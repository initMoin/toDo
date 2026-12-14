import { defineConfig, devices } from "@playwright/test";
import shared from "./playwright.config";

const reviewBuiltWorker = process.env.TODO_WEB_REVIEW_BUILT === "1";

export default defineConfig({
  ...shared,
  testIgnore: [],
  testMatch: "**/product-review.spec.ts",
  workers: 2,
  use: { ...shared.use, baseURL: "http://127.0.0.1:3003", trace: "off", screenshot: "off", video: "off", serviceWorkers: "block", actionTimeout: 10_000 },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
  ],
  webServer: { command: reviewBuiltWorker
      ? "npm run build && wrangler dev --local --ip 127.0.0.1 --port 3003 --config dist/server/wrangler.json"
      : "npm run dev -- --port 3003",
    url: "http://127.0.0.1:3003", reuseExistingServer: false, timeout: 120_000,
    env: { VITE_SUPABASE_URL: "https://web-review-test.invalid", VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test_only" } },
});

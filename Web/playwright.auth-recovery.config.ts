import { defineConfig } from "@playwright/test";
import shared from "./playwright.config";

export default defineConfig({
  ...shared,
  testIgnore: [],
  testMatch: ["**/auth-recovery.spec.ts", "**/password-sign-in.spec.ts"],
  use: { ...shared.use, baseURL: "http://127.0.0.1:3002", trace: "off", screenshot: "off", video: "off" },
  webServer: {
    command: "npm run dev -- --port 3002",
    url: "http://127.0.0.1:3002",
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      VITE_SUPABASE_URL: "https://auth-recovery-test.invalid",
      VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_test_only",
    },
  },
});

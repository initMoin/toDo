import { defineConfig } from "@playwright/test";
import shared from "./playwright.config";

// The installed runner also captures failure accessibility snapshots even when
// traces/screenshots are off. Those snapshots can contain an entered OTP.
process.env.PLAYWRIGHT_NO_COPY_PROMPT = "1";

export default defineConfig({
  ...shared,
  testIgnore: [],
  testMatch: "**/authenticated-contract.spec.ts",
  fullyParallel: false,
  workers: 1,
  use: { ...shared.use, trace: "off", screenshot: "off", video: "off", serviceWorkers: "block" },
  webServer: {
    command: "npm run dev",
    url: process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:3000",
    reuseExistingServer: false,
    timeout: 120_000,
  },
});

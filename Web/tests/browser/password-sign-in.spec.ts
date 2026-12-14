import { expect, test, type Page } from "@playwright/test";
import { mockRealtime } from "./realtimeMock";

const accountID = "a1111111-1111-4111-8111-111111111111";
const storageKey = "sb-auth-recovery-test-auth-token";
const password = "synthetic-password";
async function fixture(page: Page, options: { status?: number; aal1?: boolean; locked?: boolean; mismatch?: boolean; pause?: "endpoint" | "sdk" } = {}) {
  const now = Math.floor(Date.now() / 1000);
  const user = { id: accountID, aud: "authenticated", role: "authenticated", email: "private@example.test",
    email_confirmed_at: "2026-01-01T00:00:00Z", identities: [], app_metadata: { provider: "email", providers: ["email"] }, user_metadata: {},
    factors: [{ id: "f1111111-1111-4111-8111-111111111111", factor_type: "totp", status: "verified", friendly_name: "Native authenticator" }] };
  const claims = Buffer.from(JSON.stringify({ sub: accountID, role: "authenticated", aal: options.aal1 ? "aal1" : "aal2", exp: now + 3600, amr: [{ method: "totp", timestamp: now }] })).toString("base64url");
  const tokens = { access_token: `eyJhbGciOiJIUzI1NiJ9.${claims}.synthetic-signature`, refresh_token: "synthetic-refresh" };
  const requests: string[] = [];
  let entered = false;
  let release!: () => void;
  const gate = new Promise<void>((done) => { release = done; });
  await mockRealtime(page);
  await page.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === "http://127.0.0.1:3002" || !["http:", "https:"].includes(url.protocol)) return route.continue();
    if (url.origin !== "https://auth-recovery-test.invalid") throw new Error("External test transport refused.");
    requests.push(url.pathname);
    const json = (body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    if (url.pathname === "/functions/v1/username-password-sign-in") {
      expect(request.postDataJSON()).toEqual({ username: "password_fixture", password, totp_code: "123456" });
      expect(request.headers().authorization).toBeUndefined();
      expect(request.headers()["x-client-info"]).toBeUndefined();
      entered = options.pause !== "sdk";
      if (options.pause === "endpoint") await gate;
      return json(options.status ? { error: "Private diagnostic must not reach UI." } : tokens, options.status ?? 200).catch(() => {});
    }
    if (url.pathname === "/auth/v1/user") {
      if (options.pause === "sdk") { entered = true; await gate; }
      return json(options.mismatch ? { ...user, id: "b2222222-2222-4222-8222-222222222222" } : user).catch(() => {});
    }
    if (url.pathname === "/auth/v1/logout") return json({});
    if (url.pathname === "/auth/v1/settings") return json({ passkeys_enabled: false });
    if (url.pathname === "/rest/v1/rpc/current_account_mfa_recovery_status") return json(options.locked
      ? { locked: true, state: "locked", operation_id: "d1111111-1111-4111-8111-111111111111" }
      : { locked: false, state: "none" });
    if (url.pathname === "/rest/v1/profiles") return json({ id: accountID, username: "password_fixture", avatar_path: null, account_setup_version: 2 });
    if (url.pathname === "/rest/v1/current_account_entitlements") return json([{ account_id: accountID, entitlement_key: "todo_plus", status: "active", access_mode: "full" }]);
    if (url.pathname.startsWith("/auth/v1/token") || url.pathname === "/auth/v1/otp" || url.pathname === "/auth/v1/verify") throw new Error("No password/email fallback is allowed.");
    return json([]);
  });
  return { requests, release, entered: () => entered };
}

async function enterPassword(page: Page) {
  await page.goto("/");
  await page.getByLabel("Username", { exact: true }).fill("password_fixture");
  await page.getByRole("button", { name: "Move forward to sign-in options" }).click();
  await expect(page.getByRole("button", { name: "Use an email code", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Use password", exact: true }).click();
  await expect(page.getByLabel("Email", { exact: true })).toHaveCount(0);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await expect(page.locator(".sign-in-email-form").getByRole("button", { name: "Sign in", exact: true })).toBeDisabled();
  await page.getByLabel("Authenticator code", { exact: true }).fill("123456");
  await page.locator(".sign-in-email-form").getByRole("button", { name: "Sign in", exact: true }).click();
}

test("password and TOTP bootstrap resolves only the returned AAL2 account", async ({ page }) => {
  const f = await fixture(page);
  await enterPassword(page);
  await expect(page.getByRole("heading", { name: "What matters now?", exact: true })).toBeVisible();
  expect(f.requests.filter((p) => p.endsWith("username-password-sign-in"))).toHaveLength(1);
  expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)!).user.id, storageKey)).toBe(accountID);
  const saved = await page.evaluate(() => JSON.stringify([Object.entries(localStorage), Object.entries(sessionStorage)]));
  expect(saved).not.toContain(password);
  expect(saved).not.toContain("123456");
});

for (const status of [401, 404, 429]) {
  test(`password bootstrap HTTP ${status} fails closed without fallback or credential retention`, async ({ page }) => {
    const f = await fixture(page, { status });
    await enterPassword(page);
    await expect(page.getByRole("alert")).toBeVisible();
    await expect(page.getByLabel("Password", { exact: true })).toHaveValue("");
    await expect(page.getByLabel("Authenticator code", { exact: true })).toHaveValue("");
    expect(f.requests.some((p) => p.startsWith("/rest/"))).toBe(false);
    expect(await page.evaluate((key) => localStorage.getItem(key), storageKey)).toBeNull();
    await expect(page.locator("body")).not.toContainText("Private diagnostic");
  });
}

test("an AAL1 password response never reaches SDK persistence or account reads", async ({ page }) => {
  const f = await fixture(page, { aal1: true });
  await enterPassword(page);
  await expect(page.getByRole("alert")).toBeVisible();
  expect(f.requests).toEqual(["/functions/v1/username-password-sign-in"]);
  expect(await page.evaluate((key) => localStorage.getItem(key), storageKey)).toBeNull();
});

test("a valid password response still obeys the existing recovery lock", async ({ page }) => {
  const f = await fixture(page, { locked: true });
  await enterPassword(page);
  await expect(page.getByRole("heading", { name: "recover in the app" })).toBeVisible();
  expect(f.requests.some((p) => ["/rest/v1/profiles", "/rest/v1/current_account_entitlements", "/rest/v1/todos"].includes(p))).toBe(false);
});

for (const pause of ["endpoint", "sdk"] as const) {
  test(`cancelling a delayed ${pause} cannot restore the password session`, async ({ page }) => {
    const f = await fixture(page, { pause });
    try {
      await enterPassword(page);
      await expect.poll(f.entered).toBe(true);
      await page.getByRole("button", { name: "Other options", exact: true }).click();
    } finally { f.release(); }
    await expect(page.getByRole("heading", { name: "What matters now?", exact: true })).toHaveCount(0);
    await expect.poll(() => page.evaluate((key) => localStorage.getItem(key), storageKey)).toBeNull();
    await page.getByRole("button", { name: "Use password", exact: true }).click();
    await expect(page.getByLabel("Password", { exact: true })).toHaveValue("");
    await expect(page.getByLabel("Authenticator code", { exact: true })).toHaveValue("");
    expect(f.requests.some((p) => p.startsWith("/rest/"))).toBe(false);
    expect(f.requests.includes("/auth/v1/logout")).toBe(false);
  });
}

test("a cross-tab sign-out cancels an in-flight password request before session adoption", async ({ page }) => {
  const f = await fixture(page, { pause: "endpoint" });
  try {
    await enterPassword(page);
    await expect.poll(f.entered).toBe(true);
    const aborted = page.waitForEvent("requestfailed", { predicate: (request) => request.url().endsWith("/username-password-sign-in") });
    await page.evaluate((key) => {
      const channel = new BroadcastChannel(key);
      channel.postMessage({ event: "SIGNED_OUT", session: null });
      channel.close();
    }, storageKey);
    await aborted;
  } finally { f.release(); }
  expect(await page.evaluate((key) => localStorage.getItem(key), storageKey)).toBeNull();
  expect(f.requests.some((p) => p.startsWith("/rest/"))).toBe(false);
});

test("a mismatched SDK account cannot adopt the password response", async ({ page }) => {
  const f = await fixture(page, { mismatch: true });
  await enterPassword(page);
  await expect.poll(() => f.requests.includes("/auth/v1/logout")).toBe(true);
  await expect.poll(() => page.evaluate((key) => localStorage.getItem(key), storageKey)).toBeNull();
  expect(f.requests.some((p) => p.startsWith("/rest/"))).toBe(false);
});

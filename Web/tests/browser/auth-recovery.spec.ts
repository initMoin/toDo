import { expect, test, type Page } from "@playwright/test";
import { mockRealtime } from "./realtimeMock";

const accountID = "a1111111-1111-4111-8111-111111111111";
const factorID = "f1111111-1111-4111-8111-111111111111";
const storageKey = "sb-auth-recovery-test-auth-token";

type Options = { initial?: "signedOut" | "aal1" | "aal2"; verifiedEmail?: boolean; cachedFactors?: boolean; hasFactor?: boolean; hasUsername?: boolean; pauseVerification?: boolean; statusBody?: unknown; statusHTTP?: number; deletionBody?: unknown; deletionHTTP?: number; passkeysEnabled?: boolean };

async function mockAuth(page: Page, options: Options = {}) {
  const factor = { id: factorID, friendly_name: "Native authenticator", factor_type: "totp", status: "verified", created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z" };
  const user = { id: accountID, aud: "authenticated", role: "authenticated", email: "fixture@example.test", email_confirmed_at: options.verifiedEmail === false ? undefined : "2026-01-01T00:00:00Z", factors: options.hasFactor === false ? [] : [factor], app_metadata: { provider: "email", providers: ["email"] }, user_metadata: {}, identities: [], created_at: "2026-01-01T00:00:00Z" };
  function sessionFor(aal: "aal1" | "aal2") {
    const now = Math.floor(Date.now() / 1000);
    const amr = [{ method: "password", timestamp: now }, ...(aal === "aal2" ? [{ method: "totp", timestamp: now }] : [])];
    const payload = Buffer.from(JSON.stringify({ sub: accountID, role: "authenticated", exp: now + 3600, aal, amr })).toString("base64url");
    return { access_token: `eyJhbGciOiJIUzI1NiJ9.${payload}.synthetic-signature`, refresh_token: "synthetic-refresh-token", expires_in: 3600, expires_at: now + 3600, token_type: "bearer", user: options.cachedFactors === false && aal === "aal1" ? { ...user, factors: [] } : user };
  }
  let session = sessionFor(options.initial === "aal2" ? "aal2" : "aal1");
  const accountRequests: string[] = [];
  const authWrites: string[] = [];
  const authReads: string[] = [];
  const emailTokens: string[] = [];
  const statusRequests: string[] = [];
  let statusBody: unknown = options.statusBody === undefined ? { locked: false, state: "none" } : options.statusBody;
  let statusHTTP = options.statusHTTP ?? 200;
  let pauseNextStatus = false;
  let releaseStatus: (() => void) | null = null;
  let releaseVerification!: () => void;
  const verificationGate = new Promise<void>((resolve) => { releaseVerification = resolve; });
  await page.addInitScript(({ key, fixture }) => {
    if (fixture && !sessionStorage.getItem("synthetic-auth-seeded")) {
      localStorage.setItem(key, JSON.stringify(fixture));
      sessionStorage.setItem("synthetic-auth-seeded", "yes");
    }
  }, { key: storageKey, fixture: options.initial === "signedOut" ? null : session });
  await mockRealtime(page, (topic) => accountRequests.push(`realtime:${topic}`));
  await page.route("https://auth-recovery-test.invalid/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const json = (value: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(value) });
    if (url.pathname.startsWith("/auth/v1/")) {
      if (request.method() !== "GET") authWrites.push(url.pathname);
      else authReads.push(url.pathname);
      if (url.pathname === "/auth/v1/settings") return json({ passkeys_enabled: options.passkeysEnabled ?? false });
      if (url.pathname === "/auth/v1/passkeys") return json([{ id: "native-passkey", friendly_name: "Native passkey", created_at: "2026-01-01T00:00:00Z" }]);
      if (url.pathname === "/auth/v1/user") return json(user);
      if (url.pathname === "/auth/v1/token") { session = sessionFor("aal1"); return json(session); }
      if (url.pathname === "/auth/v1/otp") return json({});
      if (url.pathname === "/auth/v1/verify") {
        emailTokens.push(request.postDataJSON().token);
        if (request.postDataJSON().token !== "1234567") return json({ code: "otp_expired", msg: "Email code not accepted." }, 403);
        session = sessionFor("aal1");
        return json(session);
      }
      if (url.pathname === `/auth/v1/factors/${factorID}/challenge`) return json({ id: "synthetic-challenge", type: "totp", expires_at: Math.floor(Date.now() / 1000) + 60 });
      if (url.pathname === `/auth/v1/factors/${factorID}/verify`) {
        if (request.postDataJSON().code !== "123456") return json({ code: "mfa_verification_failed", msg: "Incorrect authenticator code." }, 422);
        if (options.pauseVerification) await verificationGate;
        session = sessionFor("aal2");
        return json(session);
      }
      if (url.pathname === "/auth/v1/logout") return json({});
      return json([]);
    }
    if (url.pathname === "/rest/v1/rpc/current_account_mfa_recovery_status") {
      statusRequests.push(url.pathname);
      expect(request.method()).toBe("POST");
      expect(request.postDataJSON()).toEqual({});
      const body = statusBody;
      const http = statusHTTP;
      if (pauseNextStatus) {
        pauseNextStatus = false;
        await new Promise<void>((resolve) => { releaseStatus = resolve; });
      }
      return json(body, http);
    }
    accountRequests.push(url.pathname);
    if (url.pathname === "/functions/v1/delete-account") return json(options.deletionBody === undefined ? { deleted: true } : options.deletionBody, options.deletionHTTP ?? 200);
    if (url.pathname === "/rest/v1/profiles") {
      const profile = { id: accountID, username: options.hasUsername === false ? null : "recovery_fixture", account_setup_version: 2, avatar_path: null };
      return json(request.headers().accept?.includes("vnd.pgrst.object") ? profile : [profile]);
    }
    if (url.pathname === "/rest/v1/current_account_entitlements") return json([{ account_id: accountID, entitlement_key: "todo_plus", status: "active", access_mode: "full", expires_at: null, web_read_only_until: null }]);
    return json([]);
  });
  return { accountRequests, authWrites, authReads, emailTokens, statusRequests, releaseVerification,
    setStatus: (value: unknown, http = 200) => { statusBody = value; statusHTTP = http; },
    pauseStatus: () => { pauseNextStatus = true; },
    releaseStatus: () => releaseStatus?.() };
}

async function storageSnapshot(page: Page) {
  return page.evaluate(async (key) => {
    const persistent = Object.keys(localStorage).sort().map((name) => [name, localStorage.getItem(name)]);
    const transient = Object.keys(sessionStorage).sort().map((name) => [name, sessionStorage.getItem(name)]);
    const bytes = new TextEncoder().encode(JSON.stringify([persistent, transient]));
    const digest = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))).map((value) => value.toString(16).padStart(2, "0")).join("");
    return { accountID: JSON.parse(localStorage.getItem(key) ?? "null")?.user?.id, digest };
  }, storageKey);
}

for (const verifiedEmail of [true, false]) {
  test(`lost-authenticator guidance keeps the ${verifiedEmail ? "verified" : "unverified"}-email account gated`, async ({ page }) => {
    const fixture = await mockAuth(page, { verifiedEmail });
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Verify your account." })).toBeVisible();
    const before = await storageSnapshot(page);
    await page.getByRole("button", { name: "Lost access to your authenticator?" }).click();
    const heading = page.getByRole("heading", { name: "recover in the app" });
    await expect(heading).toBeVisible();
    await expect(heading).toBeFocused();
    await expect(page.getByText(/Open the installed toDō app on iOS, iPadOS, Android, or Mac/)).toBeVisible();
    await expect(page.getByText(/An email code does not replace MFA/)).toBeVisible();
    await expect(page.getByText(/Never send support your password/)).toBeVisible();
    await expect(page.getByLabel("Email code", { exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Send code", exact: true })).toHaveCount(0);
    if (verifiedEmail) {
      await expect(page.getByText(/already-verified email in that app/)).toBeVisible();
      await expect(page.getByRole("link", { name: "security@iamshift.dev" })).toHaveCount(0);
    } else {
      await expect(page.getByRole("link", { name: "security@iamshift.dev" })).toHaveAttribute("href", "mailto:security@iamshift.dev");
    }
    expect(await storageSnapshot(page)).toEqual(before);
    expect(before.accountID).toBe(accountID);
    expect(fixture.authWrites).toEqual([]);
    expect(fixture.accountRequests).toEqual([]);
    expect(fixture.statusRequests.length).toBeGreaterThan(0);

    // Direct navigation must not cause background account reads before MFA.
    for (const path of ["/todos", "/todos/synthetic", "/account", "/account/collabs", "/settings/data", "/stats"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { name: "Verify your account." })).toBeVisible();
    }
    expect(fixture.accountRequests).toEqual([]);
    expect(fixture.authWrites).toEqual([]);
    expect(fixture.authReads.every((path) => path === "/auth/v1/user")).toBe(true);
  });
}

test("fresh verified factors block a session whose cached factor metadata is stale", async ({ page }) => {
  const fixture = await mockAuth(page, { cachedFactors: false });
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Lost access to your authenticator?" })).toBeVisible();
  expect(fixture.accountRequests).toEqual([]);
});

test("recovery guidance preserves six-digit TOTP verification and account ownership", async ({ page }) => {
  const fixture = await mockAuth(page);
  await page.goto("/");
  await page.getByRole("button", { name: "Lost access to your authenticator?" }).click();
  await page.getByRole("button", { name: "Back to authenticator" }).click();
  const input = page.getByLabel("Authenticator code");
  await expect(input).toHaveAttribute("maxlength", "6");
  await input.fill("000000");
  await page.getByRole("button", { name: "Verify", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Incorrect authenticator code.");
  expect(fixture.accountRequests).toEqual([]);
  await input.fill("123456");
  await input.press("Enter");
  await expect(page.getByRole("heading", { name: "What matters now?" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Lost access to your authenticator?" })).toHaveCount(0);
  expect((await storageSnapshot(page)).accountID).toBe(accountID);
  expect(fixture.accountRequests).toContain("/rest/v1/profiles");
  expect(fixture.accountRequests).toContain("/rest/v1/current_account_entitlements");
  expect(fixture.authWrites.some((path) => ["/auth/v1/otp", "/auth/v1/verify"].includes(path))).toBe(false);
});

test("recovery action is absent from signed-out, setup, and resolved views", async ({ browser }) => {
  for (const options of [{ initial: "signedOut" as const }, { hasFactor: false, hasUsername: false }, { initial: "aal2" as const }]) {
    const context = await browser.newContext({ baseURL: "http://127.0.0.1:3002" });
    const page = await context.newPage();
    await mockAuth(page, options);
    await page.goto("/");
    if (options.initial === "signedOut") await expect(page.getByLabel("Username")).toBeVisible();
    else if (options.initial === "aal2") await expect(page.getByRole("heading", { name: "What matters now?" })).toBeVisible();
    else await expect(page.getByRole("heading", { name: "Finish your toDō account." })).toBeVisible();
    await expect(page.getByRole("button", { name: "Lost access to your authenticator?" })).toHaveCount(0);
    await context.close();
  }
});

test("a failed passkey attempt keeps sign-in options and the entered username", async ({ page }) => {
  const fixture = await mockAuth(page, { initial: "signedOut" });
  let respond!: () => void;
  const response = new Promise<void>((resolve) => { respond = resolve; });
  const optionsURL = "https://auth-recovery-test.invalid/auth/v1/passkeys/authentication/options";
  await page.route(optionsURL, async (route) => {
    await response;
    await route.fulfill({ status: 400, json: { msg: "Passkey sign-in unavailable." } });
  });

  await page.goto("/");
  const username = page.getByLabel("Username", { exact: true });
  await username.fill("recovery_fixture");
  await page.getByRole("button", { name: "Move forward to sign-in options" }).click();
  const passkey = page.getByRole("button", { name: "Use passkey", exact: true });
  const request = page.waitForRequest(optionsURL);
  try {
    await passkey.click();
    await request;
    await expect(passkey).toBeDisabled({ timeout: 1000 });
  } finally {
    respond();
  }

  await expect(page.getByRole("alert")).toContainText("Passkey sign-in unavailable.");
  await expect(page.getByRole("button", { name: "Use password", exact: true })).toBeEnabled();
  await page.getByRole("button", { name: "Change username" }).click();
  await expect(username).toHaveValue("recovery_fixture");
  expect(fixture.statusRequests).toEqual([]);
  expect(fixture.accountRequests).toEqual([]);
});

for (const enabled of [false, true]) {
  test(`Account Security respects server passkey capability (${enabled ? "enabled" : "disabled"})`, async ({ page }) => {
    const fixture = await mockAuth(page, { initial: "aal2", passkeysEnabled: enabled });
    await page.goto("/account");
    const row = page.locator(".account-security-row").filter({ hasText: "Passkeys" });
    await expect(row).toContainText(enabled ? "1 connected" : "Not available");
    expect(fixture.authReads.includes("/auth/v1/passkeys")).toBe(enabled);
    expect(fixture.authWrites).toEqual([]);
  });
}

test("account setup email accepts seven digits and still cannot bypass an existing TOTP factor", async ({ page }) => {
  const fixture = await mockAuth(page, { initial: "signedOut" });
  await page.goto("/");
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await page.getByLabel("Username").fill("recovery_fixture");
  await page.getByRole("button", { name: "Move forward to sign-in options" }).click();
  await page.getByRole("button", { name: "Use email", exact: true }).click();
  await page.getByLabel("Email", { exact: true }).fill("fixture@example.test");
  await page.getByRole("button", { name: "Send code", exact: true }).click();
  const code = page.getByLabel("Email code", { exact: true });
  await expect(code).toHaveAttribute("maxlength", "7");
  await code.fill("123456");
  await expect(page.getByRole("button", { name: "Verify email", exact: true })).toBeDisabled();
  await code.fill("0000000");
  await page.getByRole("button", { name: "Verify email", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Email code not accepted.");
  await expect(code).toBeVisible();
  await code.fill("1234567");
  await page.getByRole("button", { name: "Verify email", exact: true }).click();
  await expect(page.getByRole("button", { name: "Lost access to your authenticator?" })).toBeVisible();
  expect(fixture.emailTokens).toEqual(["0000000", "1234567"]);
  expect(fixture.accountRequests).toEqual([]);
});

test("native recovery guidance remains readable and keyboard-accessible at phone width", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await mockAuth(page, { verifiedEmail: false });
  await page.goto("/");
  const action = page.getByRole("button", { name: "Lost access to your authenticator?" });
  await action.focus();
  await action.press("Enter");
  await expect(page.getByRole("heading", { name: "recover in the app" })).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await expect(page.getByRole("link", { name: "security@iamshift.dev" })).toBeVisible();
});

test("sign-out keeps Back, Forward and protected direct routes free of prior account content", async ({ page }) => {
  const fixture = await mockAuth(page, { initial: "aal2" });
  await page.goto("/account/profile");
  await expect(page.getByRole("heading", { name: "my profile", exact: true })).toBeAttached();
  await page.goto("/account");
  await page.getByRole("button", { name: "Sign Out", exact: true }).click();
  await expect(page.getByLabel("Username", { exact: true })).toBeVisible();
  fixture.accountRequests.length = 0;
  await page.goBack();
  await expect(page.getByLabel("Username", { exact: true })).toBeVisible();
  await expect(page.locator(".profile-summary")).toHaveCount(0);
  await page.goForward();
  await expect(page.getByLabel("Username", { exact: true })).toBeVisible();
  for (const route of ["/settings/data", "/account/collabs", "/todos"]) {
    await page.goto(route);
    await expect(page.getByLabel("Username", { exact: true })).toBeVisible();
    await expect(page.locator(".profile-summary, .collab-member-list, .todo-row")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Export account data", exact: true })).toHaveCount(0);
  }
  expect(await page.evaluate(key => localStorage.getItem(key), storageKey)).toBeNull();
  expect(fixture.accountRequests).toEqual([]);
});

test("a refresh returning AAL1 re-gates a previously resolved account before account reads", async ({ page }) => {
  const fixture = await mockAuth(page, { initial: "aal2" });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "What matters now?" })).toBeVisible();
  fixture.accountRequests.length = 0;
  await page.evaluate(async () => {
    const modulePath = "/lib/supabase.ts";
    const { supabase } = await import(modulePath);
    const result = await supabase.auth.refreshSession();
    if (result.error) throw new Error("Synthetic refresh failed.");
  });
  await expect(page.getByRole("button", { name: "Lost access to your authenticator?" })).toBeVisible();
  expect(fixture.accountRequests).toEqual([]);
  expect(fixture.authWrites).toEqual(["/auth/v1/token"]);
  expect((await storageSnapshot(page)).accountID).toBe(accountID);
});

test("recovery guidance stays transient while reloads and another tab remain gated", async ({ page }) => {
  const fixture = await mockAuth(page);
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Lost access to your authenticator?" })).toBeVisible();
  const anotherPage = await page.context().newPage();
  const anotherFixture = await mockAuth(anotherPage);
  await anotherPage.goto("/account");
  await expect(anotherPage.getByRole("heading", { name: "Verify your account." })).toBeVisible();
  const before = await storageSnapshot(page);
  await page.getByRole("button", { name: "Lost access to your authenticator?" }).click();
  await expect(anotherPage.getByRole("heading", { name: "recover in the app" })).toHaveCount(0);
  expect(await storageSnapshot(anotherPage)).toEqual(before);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Verify your account." })).toBeVisible();
  await expect(page.getByRole("heading", { name: "recover in the app" })).toHaveCount(0);
  expect(fixture.accountRequests.concat(anotherFixture.accountRequests)).toEqual([]);
  expect(fixture.authWrites.concat(anotherFixture.authWrites)).toEqual([]);
});

test("a delayed MFA callback cannot restore the account after a cross-tab sign-out", async ({ page }) => {
  const fixture = await mockAuth(page, { pauseVerification: true });
  try {
    await page.goto("/");
    await page.getByLabel("Authenticator code").fill("123456");
    await page.getByRole("button", { name: "Verify", exact: true }).click();
    await expect.poll(() => fixture.authWrites.includes(`/auth/v1/factors/${factorID}/verify`)).toBe(true);
    // Simulate the existing SDK's signed-out BroadcastChannel callback from
    // another tab. Only synthetic fixture storage is cleared here.
    await page.evaluate((key) => {
      localStorage.removeItem(key);
      const channel = new BroadcastChannel(key);
      channel.postMessage({ event: "SIGNED_OUT", session: null });
      channel.close();
    }, storageKey);
    await expect(page.getByLabel("Username")).toBeVisible();
    fixture.releaseVerification();
    await expect.poll(() => fixture.authWrites.includes("/auth/v1/logout")).toBe(true);
    await expect(page.getByLabel("Username")).toBeVisible();
    await expect.poll(() => page.evaluate((key) => localStorage.getItem(key), storageKey)).toBeNull();
    expect(fixture.accountRequests).toEqual([]);
  } finally {
    fixture.releaseVerification();
  }
});

const operationID = "c3333333-3333-4333-8333-333333333333";

for (const initial of ["aal1", "aal2"] as const) {
  test(`server recovery lock blocks ${initial} with zero factors before account data`, async ({ page }) => {
    const fixture = await mockAuth(page, { initial, hasFactor: false, statusBody: { locked: true, state: "enrolling", operation_id: operationID } });
    await page.goto("/settings/data");
    await expect(page.getByRole("heading", { name: "recover in the app" })).toBeVisible();
    await expect(page.getByText(/An email code does not replace MFA/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Lost access to your authenticator?" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Delete Account", exact: true })).toHaveCount(0);
    expect(fixture.accountRequests).toEqual([]);
    expect(fixture.authWrites).toEqual([]);
    await page.getByRole("button", { name: "Check again" }).click();
    await expect(page.getByRole("heading", { name: "recover in the app" })).toBeVisible();
    expect(fixture.accountRequests).toEqual([]);
    expect((await storageSnapshot(page)).accountID).toBe(accountID);
  });
}

test("a retained recovery epoch denies an earlier AAL2 session", async ({ page }) => {
  const fixture = await mockAuth(page, { initial: "aal2", statusBody: { locked: true, state: "reauthenticate" } });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Sign in again." })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign out", exact: true })).toBeVisible();
  await expect(page.getByLabel("Authenticator code")).toHaveCount(0);
  expect(fixture.accountRequests).toEqual([]);
});

for (const [label, body, http] of [
  ["missing RPC", null, 404],
  ["deleted principal (42501)", { code: "42501", message: "Authentication required" }, 403],
  ["null", null, 200],
  ["array", [], 200],
  ["unknown state", { locked: true, state: "completing", operation_id: operationID }, 200],
  ["missing operation", { locked: true, state: "locked" }, 200],
  ["invalid operation", { locked: true, state: "locked", operation_id: "invalid" }, 200],
  ["contradictory clear", { locked: false, state: "none", operation_id: operationID }, 200],
] as const) {
  test(`${label} Status fails closed without data or authenticator management`, async ({ page }) => {
    const fixture = await mockAuth(page, { initial: "aal2", statusBody: body, statusHTTP: http });
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Account security unavailable." })).toBeVisible();
    await expect(page.getByRole("button", { name: "Check again" })).toBeVisible();
    expect(fixture.accountRequests).toEqual([]);
    expect(fixture.authWrites).toEqual([]);
  });
}

test("PASSWORD_RECOVERY cannot inherit a resolved account through a new lock", async ({ page }) => {
  const fixture = await mockAuth(page, { initial: "aal2" });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "What matters now?" })).toBeVisible();
  fixture.accountRequests.length = 0;
  fixture.setStatus({ locked: true, state: "locked", operation_id: operationID });
  await page.evaluate((key) => {
    const channel = new BroadcastChannel(key);
    channel.postMessage({ event: "PASSWORD_RECOVERY", session: JSON.parse(localStorage.getItem(key)!) });
    channel.close();
  }, storageKey);
  await expect(page.getByRole("heading", { name: "recover in the app" })).toBeVisible();
  expect(fixture.accountRequests).toEqual([]);
  expect(fixture.authWrites).toEqual([]);
});

test("a delayed clear Status cannot restore data after sign-out", async ({ page }) => {
  const fixture = await mockAuth(page, { initial: "aal2" });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "What matters now?" })).toBeVisible();
  const statusCount = fixture.statusRequests.length;
  fixture.accountRequests.length = 0;
  fixture.pauseStatus();
  try {
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect.poll(() => fixture.statusRequests.length).toBeGreaterThan(statusCount);
    await page.evaluate(async () => {
      const modulePath = "/lib/supabase.ts";
      const { supabase } = await import(modulePath);
      await supabase.auth.signOut({ scope: "local" });
    });
    await expect(page.getByLabel("Username")).toBeVisible();
    fixture.releaseStatus();
    await expect(page.getByRole("heading", { name: "What matters now?" })).toHaveCount(0);
    expect(fixture.accountRequests).toEqual([]);
    expect((await storageSnapshot(page)).accountID).toBeUndefined();
  } finally { fixture.releaseStatus(); }
});

for (const event of ["TOKEN_REFRESHED", "USER_UPDATED"]) {
  test(`a delayed ${event} callback cannot restore a signed-out account`, async ({ page }) => {
    const fixture = await mockAuth(page, { initial: "aal2" });
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "What matters now?" })).toBeVisible();
    fixture.accountRequests.length = 0;
    await page.evaluate(async ({ key, event }) => {
      const oldSession = JSON.parse(localStorage.getItem(key)!);
      const modulePath = "/lib/supabase.ts";
      const { supabase } = await import(modulePath);
      await supabase.auth.signOut({ scope: "local" });
      const channel = new BroadcastChannel(key);
      channel.postMessage({ event, session: oldSession });
      channel.close();
    }, { key: storageKey, event });
    await expect(page.getByLabel("Username")).toBeVisible();
    await expect(page.getByRole("heading", { name: "What matters now?" })).toHaveCount(0);
    expect(fixture.accountRequests).toEqual([]);
    expect((await storageSnapshot(page)).accountID).toBeUndefined();
  });
}

test("an active lock with no verified email directs only to security support", async ({ page }) => {
  const fixture = await mockAuth(page, { initial: "aal2", verifiedEmail: false, hasFactor: false,
    statusBody: { locked: true, state: "needs_support", operation_id: operationID } });
  await page.goto("/");
  await expect(page.getByRole("link", { name: "security@iamshift.dev" })).toHaveAttribute("href", "mailto:security@iamshift.dev");
  await expect(page.getByText(/Never send support your password/)).toBeVisible();
  expect(fixture.accountRequests).toEqual([]);
  expect(fixture.authWrites).toEqual([]);
});

test("focus, reconnect, visibility and pageshow recheck admission before stale refreshes", async ({ browser }) => {
  for (const event of ["focus", "online", "visibilitychange", "pageshow"]) {
    const context = await browser.newContext({ baseURL: "http://127.0.0.1:3002" });
    const page = await context.newPage();
    const fixture = await mockAuth(page, { initial: "aal2" });
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "What matters now?" })).toBeVisible();
    fixture.accountRequests.length = 0;
    fixture.setStatus({ locked: true, state: "enrolling", operation_id: operationID });
    await page.evaluate((name) => (name === "visibilitychange" ? document : window).dispatchEvent(new Event(name)), event);
    await expect(page.getByRole("heading", { name: "recover in the app" })).toBeVisible();
    expect(fixture.accountRequests).toEqual([]);
    await context.close();
  }
});

test("a mutation checks Status even without a focus or Auth callback", async ({ page }) => {
  const fixture = await mockAuth(page, { initial: "aal2" });
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "What matters now?" })).toBeVisible();
  fixture.accountRequests.length = 0;
  fixture.setStatus({ locked: true, state: "needs_support", operation_id: operationID });
  const denied = await page.evaluate(async () => {
    const modulePath = "/lib/supabase.ts";
    const { supabase } = await import(modulePath);
    const { error } = await supabase.from("todos").update({ task: "synthetic" }).eq("id", "synthetic");
    return Boolean(error);
  });
  expect(denied).toBe(true);
  await expect(page.getByRole("heading", { name: "recover in the app" })).toBeVisible();
  expect(fixture.accountRequests).toEqual([]);
});

for (const [label, body, http] of [["empty", {}, 200], ["false", { deleted: false }, 200], ["failure", { error: "Unavailable" }, 500]] as const) {
  test(`account deletion ${label} response does not sign out or pretend completion`, async ({ page }) => {
    const fixture = await mockAuth(page, { initial: "aal2", deletionBody: body, deletionHTTP: http });
    await page.goto("/settings/data");
    const action = page.getByRole("button", { name: "Delete Account", exact: true });
    await expect(action).toBeVisible();
    page.once("dialog", (dialog) => dialog.accept());
    await action.click();
    await expect(page.getByRole("status")).toContainText("Account deletion could not be confirmed.");
    await expect(action).toBeEnabled();
    expect(fixture.authWrites).not.toContain("/auth/v1/logout");
    expect(fixture.accountRequests.filter((path) => path === "/functions/v1/delete-account")).toHaveLength(1);
    expect((await storageSnapshot(page)).accountID).toBe(accountID);
  });
}

test("explicit account deletion completion signs out and returns to sign-in", async ({ page }) => {
  const fixture = await mockAuth(page, { initial: "aal2" });
  await page.goto("/settings/data");
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Delete Account", exact: true }).click();
  await expect(page.getByLabel("Username")).toBeVisible();
  expect(fixture.authWrites).toContain("/auth/v1/logout");
  expect((await storageSnapshot(page)).accountID).toBeUndefined();
});

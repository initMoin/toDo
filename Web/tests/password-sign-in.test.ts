import assert from "node:assert/strict";
import test from "node:test";
import { parsePasswordSession, requestPasswordSession, PASSWORD_SIGN_IN_FAILURE, PasswordSessionValidation } from "../lib/passwordSignIn.ts";

const accountID = "a1111111-1111-4111-8111-111111111111";
const config = { url: "https://password-test.invalid", publishableKey: "public-fixture" };
const credentials = { username: "@Fixture_User", password: "synthetic-password", totpCode: "123456" };
const token = (changes = {}) => `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ sub: accountID, aal: "aal2", exp: Math.floor(Date.now() / 1000) + 3600, ...changes })).toString("base64url")}.synthetic-signature`;
const response = () => ({ access_token: token(), refresh_token: "synthetic-refresh" });

test("password bootstrap sends only the canonical public contract, once, without a bearer or email", async () => {
  let calls = 0;
  const result = await requestPasswordSession(config, credentials, new AbortController().signal, async (url, options) => {
    calls++;
    assert.equal(String(url), config.url + "/functions/v1/username-password-sign-in");
    assert.deepEqual(JSON.parse(String(options?.body)), { username: "fixture_user", password: credentials.password, totp_code: "123456" });
    assert.deepEqual(Object.fromEntries(new Headers(options?.headers)), { apikey: "public-fixture", "content-type": "application/json" });
    assert.equal(options?.credentials, "omit");
    assert.equal(options?.cache, "no-store");
    assert.equal(options?.redirect, "error");
    return Response.json(response());
  });
  assert.equal(calls, 1);
  assert.equal(result.accountID, accountID);
});

test("malformed, lower-assurance and expired responses are rejected before SDK persistence", () => {
  for (const body of [null, [], {}, { ...response(), email: "private@invalid.test" },
    { ...response(), access_token: token({ aal: "aal1" }) }, { ...response(), access_token: token({ exp: 0 }) },
    { ...response(), access_token: token({ sub: "not-a-uuid" }) }, { ...response(), refresh_token: "" }]) {
    assert.throws(() => parsePasswordSession(body), /Sign-in is unavailable/);
  }
});

test("invalid credentials and a cancelled attempt never reach transport", async () => {
  let calls = 0;
  const transport: typeof fetch = async () => { calls++; return Response.json(response()); };
  for (const patch of [{ username: ".bad" }, { password: "" }, { password: "x".repeat(129) }, { totpCode: "12345" }]) {
    await assert.rejects(requestPasswordSession(config, { ...credentials, ...patch }, new AbortController().signal, transport), /could not be verified/);
  }
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(requestPasswordSession(config, credentials, controller.signal, transport));
  assert.equal(calls, 0);
});

test("cancellation discards a delayed response without exposing its credentials", async () => {
  const controller = new AbortController();
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const pending = requestPasswordSession(config, credentials, controller.signal, async () => {
    await gate;
    return Response.json(response());
  });
  controller.abort();
  release();
  await assert.rejects(pending, /Sign-in is unavailable/);
});

test("failed, throttled and unavailable endpoints have safe errors and no automatic retry or fallback", async () => {
  for (const status of [400, 401, 403, 404, 429, 500, 503]) {
    let calls = 0;
    await assert.rejects(requestPasswordSession(config, credentials, new AbortController().signal, async () => {
      calls++;
      return Response.json({ error: credentials.password }, { status });
    }), (error: Error) => {
      assert.ok(!error.message.includes(credentials.password));
      assert.equal(error.message, [400, 401, 403].includes(status) ? PASSWORD_SIGN_IN_FAILURE : status === 429
        ? "Too many sign-in attempts. Wait before trying again." : "Sign-in is unavailable. Try again later.");
      return true;
    });
    assert.equal(calls, 1);
  }
});

test("bootstrap refuses redirected/configuration credentials and insecure non-loopback transport", async () => {
  for (const url of ["https://secret@password-test.invalid", "https://password-test.invalid?secret=x", "http://password-test.invalid"]) {
    await assert.rejects(requestPasswordSession({ ...config, url }, credentials, new AbortController().signal,
      async () => { throw new Error("Must not call transport"); }), /Sign-in is unavailable/);
  }
});

test("cancelled SDK validation cannot reach transport, while unrelated auth remains unchanged", async () => {
  const guard = new PasswordSessionValidation();
  const finish = guard.begin("synthetic-token", () => false);
  let calls = 0;
  const transport = guard.wrap(async () => { calls++; return Response.json({}); }, config.url);
  await assert.rejects(transport(config.url + "/auth/v1/user", { headers: { authorization: "Bearer synthetic-token" } }), /cancelled/);
  assert.equal(calls, 0);
  await transport(config.url + "/auth/v1/user", { headers: { authorization: "Bearer other-token" } });
  finish();
  await transport(config.url + "/auth/v1/user", { headers: { authorization: "Bearer synthetic-token" } });
  assert.equal(calls, 2);
});

test("SDK validation arriving after account change is discarded before persistence", async () => {
  const guard = new PasswordSessionValidation();
  let current = true;
  guard.begin("synthetic-token", () => current);
  let release!: () => void;
  const gate = new Promise<void>((done) => { release = done; });
  const transport = guard.wrap(async () => { await gate; return Response.json({ user: "synthetic" }); }, config.url);
  const pending = transport(config.url + "/auth/v1/user", { headers: { authorization: "Bearer synthetic-token" } });
  current = false;
  release();
  await assert.rejects(pending, /cancelled/);
});

test("SDK user-body reads retain cancellation checks after response headers", async () => {
  const guard = new PasswordSessionValidation();
  let current = true;
  guard.begin("synthetic-token", () => current);
  const transport = guard.wrap(async () => new Response(new ReadableStream({
    start(controller) { controller.enqueue(new TextEncoder().encode("synthetic")); },
  })), config.url);
  const result = await transport(config.url + "/auth/v1/user", { headers: { authorization: "Bearer synthetic-token" } });
  current = false;
  await assert.rejects(result.json(), /cancelled/);
});

test("stalled SDK validation times out rather than holding the auth lock indefinitely", async () => {
  const guard = new PasswordSessionValidation(5);
  guard.begin("synthetic-token", () => true);
  const transport = guard.wrap((_input, init) => new Promise((_resolve, reject) => {
    init!.signal!.addEventListener("abort", () => reject(new Error("Timed out.")), { once: true });
  }), config.url);
  await assert.rejects(transport(config.url + "/auth/v1/user", { headers: { authorization: "Bearer synthetic-token" } }), /Timed out/);
});

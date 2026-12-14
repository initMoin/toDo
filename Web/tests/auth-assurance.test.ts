import assert from "node:assert/strict";
import test from "node:test";
import {
  isRecentVerification,
  latestSecondFactorTimestamp,
} from "../lib/authAssurance.ts";
import { resolveWebEntitlementState } from "../lib/webEntitlements.ts";
import { EMAIL_CODE_LENGTH, isValidEmailCode, normalizeEmailCodeInput } from "../lib/emailCode.ts";

test("email verification follows the confirmed seven-digit hosted configuration", () => {
  assert.equal(EMAIL_CODE_LENGTH, 7);
  assert.equal(isValidEmailCode("1234567"), true);
  for (const code of ["123456", "12345678", "123abc7", ""]) assert.equal(isValidEmailCode(code), false);
  assert.equal(normalizeEmailCodeInput("123 4567"), "1234567");
});

test("verified email and a recent email OTP session do not satisfy MFA", () => {
  const methods = [{ method: "otp", timestamp: 1_999 }];
  assert.equal(latestSecondFactorTimestamp(methods), null);
  assert.equal(isRecentVerification(null, accessToken({ aal: "aal1", auth_time: 1_999, amr: methods, email_verified: true }), 2_000), false);
});

test("finds the latest timestamp from a second-factor authentication method", () => {
  assert.equal(latestSecondFactorTimestamp([
    { method: "password", timestamp: 100 },
    { method: "totp", timestamp: 200 },
    { method: "mfa/totp", timestamp: 300 },
  ]), 300);
});

test("does not treat first-factor or timestamp-free methods as recent MFA", () => {
  assert.equal(latestSecondFactorTimestamp([
    "totp",
    { method: "password", timestamp: 200 },
    { method: "otp", timestamp: 300 },
  ]), null);
});

test("accepts a recent AAL2 verification and rejects stale or lower-assurance sessions", () => {
  const now = 2_000;
  assert.equal(isRecentVerification(1_500, accessToken({ aal: "aal2", auth_time: 1_000 }), now), true);
  assert.equal(isRecentVerification(1_399, accessToken({ aal: "aal2", auth_time: 1_000 }), now), false);
  assert.equal(isRecentVerification(1_999, accessToken({ aal: "aal1", auth_time: 1_999 }), now), false);
});

test("uses AAL2 auth_time only when detailed MFA timestamps are unavailable", () => {
  const now = 2_000;
  assert.equal(isRecentVerification(null, accessToken({ aal: "aal2", auth_time: 1_800 }), now), true);
  assert.equal(isRecentVerification(null, accessToken({ aal: "aal2", auth_time: 1_000 }), now), false);
  assert.equal(isRecentVerification(null, "not-a-token", now), false);
});

test("maps server entitlements to full, read-only, paused, and denied Web states", () => {
  const base = {
    account_id: "account",
    entitlement_key: "todo_plus",
    access_mode: "full" as const,
    expires_at: null,
    source_kind: null,
    source_product_id: null,
    updated_at: null,
  };

  assert.equal(resolveWebEntitlementState([{ ...base, status: "active", web_read_only_until: null }]), "granted");
  assert.equal(resolveWebEntitlementState([{ ...base, status: "expired", access_mode: "read_only", web_read_only_until: "2026-09-10T00:00:00.000Z" }], Date.parse("2026-09-09T00:00:00.000Z")), "readOnly");
  assert.equal(resolveWebEntitlementState([{ ...base, status: "expired", web_read_only_until: "2026-09-08T00:00:00.000Z" }], Date.parse("2026-09-09T00:00:00.000Z")), "paused");
  assert.equal(resolveWebEntitlementState([]), "denied");
});

function accessToken(payload: Record<string, unknown>) {
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `header.${encodedPayload}.signature`;
}

test("read-only access ends exactly at the server deadline and rejects malformed deadlines", () => {
  const now = Date.parse("2030-01-01T00:00:00Z");
  const row = { account_id: "account", entitlement_key: "todo_plus", status: "expired",
    access_mode: "read_only" as const, expires_at: null, source_kind: null,
    source_product_id: null, updated_at: null, web_read_only_until: new Date(now + 1).toISOString() };
  assert.equal(resolveWebEntitlementState([row], now), "readOnly");
  assert.equal(resolveWebEntitlementState([row], now + 1), "paused");
  assert.equal(resolveWebEntitlementState([{ ...row, web_read_only_until: "invalid" }], now), "paused");
  assert.equal(resolveWebEntitlementState([{ ...row, entitlement_key: "founding_supporter" }], now), "denied");
});

test("a full legacy grant takes precedence over expired paid access without inventing capabilities", () => {
  const row = { account_id: "account", entitlement_key: "todo_plus", status: "expired",
    access_mode: "read_only" as const, expires_at: null, source_kind: null,
    source_product_id: null, updated_at: null, web_read_only_until: null };
  assert.equal(resolveWebEntitlementState([row, { ...row, entitlement_key: "legacy_3_1", status: "active", access_mode: "full" }]), "granted");
  assert.equal(resolveWebEntitlementState([{ ...row, status: "active" }]), "paused");
});

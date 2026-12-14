import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";

const preflight = fileURLToPath(new URL("../scripts/check-authenticated-fixture.mjs", import.meta.url));
const fixture = {
  PATH: process.env.PATH,
  VITE_SUPABASE_URL: "http://127.0.0.1:57201",
  VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_local_fixture",
  TODO_E2E_USERNAME: "todo_e2e_owner",
  TODO_E2E_EMAIL: "qa@example.test",
  TODO_E2E_PASSWORD: "local-only-password",
  TODO_E2E_TOTP_SECRET: "JBSWY3DPEHPK3PXP",
  PLAYWRIGHT_BASE_URL: "http://127.0.0.1:3000",
};

function runPreflight(overrides = {}) {
  return spawnSync(process.execPath, [preflight], {
    encoding: "utf8",
    env: { ...fixture, ...overrides },
  });
}

test("authenticated fixture accepts the designated isolated QA API and browser", () => {
  const result = runPreflight();
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Starting browser checks/);
});

test("authenticated fixture rejects other local stacks and browser ports", () => {
  for (const VITE_SUPABASE_URL of ["http://127.0.0.1:54321", "http://127.0.0.1:55421", "http://127.0.0.1:57202"]) {
    assert.equal(runPreflight({ VITE_SUPABASE_URL }).status, 1);
  }
  assert.equal(runPreflight({ PLAYWRIGHT_BASE_URL: "http://127.0.0.1:3003" }).status, 1);
});

test("authenticated fixture rejects credentials, query strings and subpaths without echoing them", () => {
  for (const VITE_SUPABASE_URL of ["http://private-user:private-password@127.0.0.1:57201", "http://127.0.0.1:57201/?private-code=123", "http://127.0.0.1:57201/rest/v1", "http://127.0.0.1:57201/#private-fragment"]) {
    const result = runPreflight({ VITE_SUPABASE_URL });
    assert.equal(result.status, 1);
    assert.doesNotMatch(result.stderr, /private-user|private-password|private-code|private-fragment/);
  }
});

test("authenticated fixture rejects a hosted Supabase project without echoing its URL", () => {
  const remoteUrl = "https://private-project-ref.supabase.co";
  const result = runPreflight({ VITE_SUPABASE_URL: remoteUrl });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /VITE_SUPABASE_URL/);
  assert.doesNotMatch(result.stderr, /private-project-ref/);
});

test("authenticated fixture rejects a hosted Playwright target", () => {
  const result = runPreflight({ PLAYWRIGHT_BASE_URL: "https://do.yourtodo.today" });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /PLAYWRIGHT_BASE_URL/);
});

test("authenticated fixture rejects privileged and placeholder keys without echoing them", () => {
  const privileged = `header.${Buffer.from(JSON.stringify({ role: "service_role" })).toString("base64url")}.signature`;
  for (const VITE_SUPABASE_PUBLISHABLE_KEY of ["sb_secret_private_fixture", privileged, "replace_with_local_public_key"]) {
    const result = runPreflight({ VITE_SUPABASE_PUBLISHABLE_KEY });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /browser-safe local publishable or anon key/);
    assert.equal(result.stderr.includes(VITE_SUPABASE_PUBLISHABLE_KEY), false);
  }
});

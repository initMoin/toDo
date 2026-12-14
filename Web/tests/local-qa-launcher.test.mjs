import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, writeFileSync, symlinkSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { qaConfiguration, readQAConfiguration, qaEnvironment, previewMatchesConfiguration } from "../scripts/start-local-qa.mjs";

const values = { VITE_SUPABASE_URL: "http://127.0.0.1:57201", VITE_SUPABASE_PUBLISHABLE_KEY: "sb_publishable_synthetic_qa" };

test("QA launcher accepts only the designated project and browser-safe key", () => {
  assert.deepEqual(qaConfiguration(values), { url: values.VITE_SUPABASE_URL, key: values.VITE_SUPABASE_PUBLISHABLE_KEY });
  for (const url of ["https://example.supabase.co", "http://127.0.0.1:54321", "http://127.0.0.1:57201/?token=x", "http://user:pass@127.0.0.1:57201"]) {
    assert.throws(() => qaConfiguration({ ...values, VITE_SUPABASE_URL: url }), /designated loopback/);
  }
});

test("QA launcher rejects privileged JWT keys and accepts only anon compatibility claims", () => {
  const key = role => `header.${Buffer.from(JSON.stringify({ role })).toString("base64url")}.signature`;
  assert.doesNotThrow(() => qaConfiguration({ ...values, VITE_SUPABASE_PUBLISHABLE_KEY: key("anon") }));
  for (const role of ["service_role", "authenticated", undefined]) assert.throws(() => qaConfiguration({ ...values, VITE_SUPABASE_PUBLISHABLE_KEY: key(role) }), /browser-safe/);
  assert.throws(() => qaConfiguration({ ...values, VITE_SUPABASE_PUBLISHABLE_KEY: "sb_secret_synthetic" }), /browser-safe/);
});

test("QA launcher does not forward fixture credentials or inherited hosted browser configuration", () => {
  const child = qaEnvironment(qaConfiguration(values), { PATH: "/synthetic/bin", VITE_SUPABASE_URL: "https://hosted.invalid", VITE_SECRET: "do-not-forward", TODO_E2E_PASSWORD: "private-fixture", TODO_E2E_TOTP_SECRET: "private-factor", SUPABASE_SERVICE_ROLE_KEY: "private-server", CLOUDFLARE_API_TOKEN: "private-tool" });
  assert.equal(child.PATH, "/synthetic/bin"); assert.equal(child.VITE_SUPABASE_URL, values.VITE_SUPABASE_URL);
  for (const key of ["VITE_SECRET", "TODO_E2E_PASSWORD", "TODO_E2E_TOTP_SECRET", "SUPABASE_SERVICE_ROLE_KEY", "CLOUDFLARE_API_TOKEN"]) assert.equal(child[key], undefined);
});

test("QA launcher validates the actual served URL and key, not just parent-process preflight", () => {
  const devModule = object => `import.meta.env = ${JSON.stringify(object)};\nexport const configured = true;`;
  const config = qaConfiguration(values);
  assert.equal(previewMatchesConfiguration(devModule(values), config), true);
  assert.equal(previewMatchesConfiguration(devModule({ ...values, VITE_SUPABASE_URL: "https://hosted.invalid" }), config), false);
  assert.equal(previewMatchesConfiguration(devModule({ ...values, VITE_SUPABASE_PUBLISHABLE_KEY: "other" }), config), false);
  for (const source of ["<html>Not the module</html>", "import.meta.env = {broken};", "import.meta.env = (() => { throw Error() })();"]) assert.equal(previewMatchesConfiguration(source, config), false);
});

test("QA fixture loading refuses broad permissions, symlinks and relative paths without rewriting files", () => {
  const directory = mkdtempSync(join(tmpdir(), "todo-web-launcher-"));
  try {
    const path = join(directory, ".env.e2e");
    const text = Object.entries(values).map(([key, value]) => `${key}=${JSON.stringify(value)}`).join("\n");
    writeFileSync(path, text, { mode: 0o600 });
    assert.deepEqual(readQAConfiguration(path), qaConfiguration(values));
    symlinkSync(path, join(directory, "link")); assert.throws(() => readQAConfiguration(join(directory, "link")), /owner-only regular/);
    writeFileSync(join(directory, "broad"), text, { mode: 0o644 }); assert.throws(() => readQAConfiguration(join(directory, "broad")), /owner-only/);
    assert.throws(() => readQAConfiguration(".env.e2e"), /absolute path/);
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

import { execFileSync } from "node:child_process";
import { createHmac, randomBytes } from "node:crypto";
import { closeSync, fsyncSync, openSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";

export const qaWorkdir = "/private/tmp/ToDoLocalSupabaseIntegration20261014";
const webRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const fixturePath = resolve(webRoot, ".env.e2e");
class FixtureError extends Error {}

export function validateLocalStatus(status, config) {
  if (!/^project_id\s*=\s*"todo-local-qa-20261014"\s*$/m.test(config)) {
    throw new FixtureError("Unexpected QA project; setup refused.");
  }
  const api = new URL(status.API_URL);
  const db = new URL(status.DB_URL);
  if (api.origin !== "http://127.0.0.1:57201" || api.username || api.password ||
      api.pathname !== "/" || api.search || api.hash || db.hostname !== "127.0.0.1" ||
      db.port !== "57202" || db.pathname !== "/postgres" ||
      !["postgres:", "postgresql:"].includes(db.protocol)) {
    throw new FixtureError("Only the designated loopback QA project is allowed.");
  }
  const publicKey = status.PUBLISHABLE_KEY || status.ANON_KEY;
  if (!publicKey || !status.SERVICE_ROLE_KEY) throw new FixtureError("Local QA keys unavailable.");
  return { apiURL: api.origin, publicKey, adminKey: status.SERVICE_ROLE_KEY };
}

export function localOnlyFetch(apiURL, transport = fetch) {
  return (input, init = {}) => {
    const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
    if (url.origin !== apiURL || url.username || url.password) {
      throw new FixtureError("Fixture transport refused an external request.");
    }
    return transport(input, { ...init, redirect: "error", signal: init.signal ?? AbortSignal.timeout(15_000) });
  };
}

export function loadLocalStatus() {
  let output;
  // Local status needs Docker/user context, not browser-worker/test-runner flags.
  const cliEnvironment = Object.fromEntries(
    ["PATH", "HOME", "USER", "TMPDIR", "DOCKER_CONTEXT", "DOCKER_HOST", "DOCKER_CONFIG", "XDG_CONFIG_HOME"]
      .filter((name) => process.env[name] !== undefined)
      .map((name) => [name, process.env[name]]),
  );
  try {
    output = execFileSync("supabase", ["status", "--workdir", qaWorkdir, "--output", "env"], {
      encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 20_000,
      env: { ...cliEnvironment, SUPABASE_TELEMETRY_DISABLED: "1" },
    });
  } catch (error) {
    const code = String(error.status ?? error.code ?? "unknown");
    const diagnostic = String(error.stderr ?? "") + String(error.stdout ?? "");
    let cliCode = "";
    try {
      const parsed = JSON.parse(String(error.stdout));
      const value = parsed.error?.code;
      if (typeof value === "string" && /^[a-z0-9_-]+$/i.test(value)) cliCode = `; ${value}`;
    } catch { /* Non-JSON errors are classified without printing output. */ }
    const reason = /permission denied|operation not permitted/i.test(diagnostic) ? "local socket permission denied" :
      /not running|no such file or directory/i.test(diagnostic) ? "local runtime unavailable" :
      /unknown flag|unknown command/i.test(diagnostic) ? "CLI option unavailable" : "status unavailable";
    throw new FixtureError(`Local QA status command failed (${/^[a-z0-9_-]+$/i.test(code) ? code : "unknown"}; ${reason}${cliCode}); no credentials printed.`);
  }
  const status = {};
  for (const line of output.split(/\r?\n/)) {
    const match = /^([A-Z_]+)=(.*)$/.exec(line);
    if (!match) continue;
    let value = match[2].trim();
    if (value.startsWith('"')) value = JSON.parse(value);
    else if (value.startsWith("'") && value.endsWith("'")) value = value.slice(1, -1);
    status[match[1]] = value;
  }
  return validateLocalStatus(status, readFileSync(resolve(qaWorkdir, "supabase/config.toml"), "utf8"));
}

function requireResult(result, stage) {
  if (result.error) {
    const code = String(result.error.status ?? result.error.code ?? "unknown");
    throw new FixtureError(`${stage} failed (${/^[a-z0-9_-]+$/i.test(code) ? code : "unknown"}).`);
  }
  return result.data;
}

export function totp(secret) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bits = [...secret.toUpperCase().replace(/=+$/, "")]
    .map((letter) => alphabet.indexOf(letter).toString(2).padStart(5, "0")).join("");
  const bytes = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(Number.parseInt(bits.slice(i, i + 8), 2));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const digest = createHmac("sha1", Buffer.from(bytes)).update(counter).digest();
  const offset = digest.at(-1) & 15;
  return String((digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

async function main() {
  try {
    execFileSync("git", ["check-ignore", "--quiet", ".env.e2e"], { cwd: webRoot, stdio: "pipe" });
  } catch {
    throw new FixtureError(".env.e2e is not ignored; setup refused.");
  }
  const local = loadLocalStatus();
  // Exclusive creation prevents replacing any existing owner credentials or symlink.
  const fd = openSync(fixturePath, "wx", 0o600);
  const options = {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: localOnlyFetch(local.apiURL) },
  };
  const admin = createClient(local.apiURL, local.adminKey, options);
  const client = createClient(local.apiURL, local.publicKey, options);
  let createdID;
  let completed = false;
  let fileClosed = false;
  try {
    const username = `web_e2e_${randomBytes(5).toString("hex")}`;
    const email = `${username}@example.test`;
    const password = randomBytes(30).toString("base64url");
    const account = requireResult(await admin.auth.admin.createUser({ email, password, email_confirm: true }), "Local account creation");
    createdID = account.user.id;
    const signedIn = requireResult(await client.auth.signInWithPassword({ email, password }), "Local password sign-in");
    if (signedIn.user.id !== createdID) throw new FixtureError("Fixture account ownership mismatch.");
    requireResult(await client.rpc("claim_account_username", { requested_username: username }), "Username claim");
    const factor = requireResult(await client.auth.mfa.enroll({ factorType: "totp", friendlyName: "moin.shift() Web E2E" }), "Local TOTP enrollment");
    if (!/^[A-Z2-7]+=*$/i.test(factor.totp.secret)) throw new FixtureError("Unexpected TOTP seed format.");
    const remaining = 30_000 - (Date.now() % 30_000);
    if (remaining < 3_000) await new Promise((done) => setTimeout(done, remaining + 100));
    requireResult(await client.auth.mfa.challengeAndVerify({ factorId: factor.id, code: totp(factor.totp.secret) }), "Local TOTP verification");
    const assurance = requireResult(await client.auth.mfa.getAuthenticatorAssuranceLevel(), "Assurance check");
    if (assurance.currentLevel !== "aal2") throw new FixtureError("Fixture did not reach AAL2.");
    requireResult(await admin.from("account_entitlements").insert({
      account_id: createdID, entitlement_key: "todo_plus", source_kind: "support",
      source_id: "local-web-e2e", status: "active",
      expires_at: new Date(Date.now() + 7 * 86_400_000).toISOString(),
    }), "Local test entitlement");
    const status = requireResult(await client.rpc("current_account_mfa_recovery_status"), "Account admission");
    if (status?.locked !== false || status.state !== "none") throw new FixtureError("Fixture admission is restricted.");
    const entitlements = requireResult(await client.from("current_account_entitlements").select("entitlement_key,access_mode"), "Entitlement verification");
    if (!entitlements.some((row) => row.entitlement_key === "todo_plus" && row.access_mode === "full")) {
      throw new FixtureError("Local test entitlement is unavailable.");
    }
    const values = {
      VITE_SUPABASE_URL: local.apiURL, VITE_SUPABASE_PUBLISHABLE_KEY: local.publicKey,
      PLAYWRIGHT_BASE_URL: "http://127.0.0.1:3000", TODO_E2E_USERNAME: username,
      TODO_E2E_EMAIL: email, TODO_E2E_PASSWORD: password, TODO_E2E_TOTP_SECRET: factor.totp.secret,
    };
    writeFileSync(fd, "# Local QA fixture generated by moin.shift(); never commit.\n" +
      Object.entries(values).map(([key, value]) => `${key}=${JSON.stringify(value)}`).join("\n") + "\n");
    fsyncSync(fd);
    closeSync(fd);
    fileClosed = true;
    completed = true;
    console.log("Local QA fixture ready. Wrote ignored .env.e2e with owner-only permissions. No credentials printed.");
  } finally {
    await client.auth.signOut({ scope: "local" }).catch(() => {});
    if (!fileClosed) closeSync(fd);
    if (!completed) {
      if (createdID) {
        const cleanup = await admin.auth.admin.deleteUser(createdID).catch(() => ({ error: true }));
        if (cleanup.error) console.error("Partial fixture cleanup needs local QA review.");
      }
      unlinkSync(fixturePath);
    }
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error?.code === "EEXIST" ? "An existing .env.e2e was preserved; setup refused." :
      error instanceof FixtureError ? error.message : "Local fixture setup failed; no credentials printed.");
    process.exitCode = 1;
  });
}

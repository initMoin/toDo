import { spawn } from "node:child_process";
import { lstatSync, readFileSync } from "node:fs";
import { createServer } from "node:net";
import { dirname, isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";
import { setTimeout as delay } from "node:timers/promises";

const webRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const qaOrigin = "http://127.0.0.1:3000";

export function qaConfiguration(values) {
  if (values.VITE_SUPABASE_URL !== "http://127.0.0.1:57201") throw new Error("QA requires the designated loopback Supabase project.");
  const key = values.VITE_SUPABASE_PUBLISHABLE_KEY;
  let safeKey = typeof key === "string" && /^sb_publishable_[A-Za-z0-9_-]+$/.test(key);
  if (!safeKey && typeof key === "string") {
    try { safeKey = JSON.parse(Buffer.from(key.split(".")[1], "base64url")).role === "anon"; } catch { /* Reject unknown/privileged keys. */ }
  }
  if (!safeKey || key.length > 8192) throw new Error("QA requires a browser-safe publishable or anon key.");
  return { url: values.VITE_SUPABASE_URL, key };
}

export function readQAConfiguration(path) {
  if (!isAbsolute(path)) throw new Error("Provide an absolute path to the existing private QA fixture.");
  const info = lstatSync(path);
  if (!info.isFile() || (info.mode & 0o077) !== 0) throw new Error("QA fixture must be an owner-only regular file; it was not changed.");
  return qaConfiguration(parseEnv(readFileSync(path, "utf8")));
}

export function qaEnvironment(configuration, parent = process.env) {
  const environment = Object.fromEntries(Object.entries(parent).filter(([key]) =>
    !/^(VITE_|TODO_E2E_|SUPABASE_)/.test(key) && !["CLOUDFLARE_API_TOKEN", "CF_API_KEY", "CF_API_TOKEN"].includes(key)));
  return { ...environment, VITE_SUPABASE_URL: configuration.url, VITE_SUPABASE_PUBLISHABLE_KEY: configuration.key,
    WRANGLER_LOG_PATH: ".wrangler/wrangler.log", WRANGLER_SEND_METRICS: "false" };
}

export function previewMatchesConfiguration(source, configuration) {
  // Parse the installed Vite dev module's JSON assignment; never evaluate JS.
  const assignment = source.match(/import\.meta\.env\s*=\s*(\{[^\n]*\})\s*;/);
  try {
    const values = JSON.parse(assignment?.[1] ?? "");
    return values.VITE_SUPABASE_URL === configuration.url && values.VITE_SUPABASE_PUBLISHABLE_KEY === configuration.key;
  } catch { return false; }
}

async function requireFreePort() {
  const server = createServer();
  await new Promise((resolve, reject) => { server.once("error", reject); server.listen({ host: "127.0.0.1", port: 3000, exclusive: true }, resolve); });
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length !== 2 || args[0] !== "--fixture") throw new Error("Use: npm run dev:qa -- --fixture /absolute/path/to/existing/.env.e2e");
  const configuration = readQAConfiguration(args[1]);
  await requireFreePort();
  // Direct Node entrypoint, not `node --env-file ... --run dev`: --run does not
  // propagate env-file values to its child command (Node CLI contract).
  const child = spawn(process.execPath, [resolve(webRoot, "node_modules/vinext/dist/cli.js"), "dev", "--hostname", "127.0.0.1", "--port", "3000"], {
    cwd: webRoot, env: qaEnvironment(configuration), stdio: "inherit",
  });
  const exit = new Promise((resolve, reject) => { child.once("error", reject); child.once("exit", code => resolve(code ?? 1)); });
  const stop = () => { child.kill("SIGTERM"); };
  process.once("SIGINT", stop); process.once("SIGTERM", stop);
  try {
    const end = Date.now() + 30_000;
    let verified = false;
    while (Date.now() < end && child.exitCode === null && child.signalCode === null) {
      let response;
      try { response = await fetch(`${qaOrigin}/lib/supabase.ts`, { redirect: "error", signal: AbortSignal.timeout(1500) }); } catch { /* Still starting. */ }
      if (response?.ok) {
        if (!previewMatchesConfiguration(await response.text(), configuration)) throw new Error("QA preview target mismatch; server stopped. Do not sign in.");
        verified = true; break;
      }
      await delay(250);
    }
    if (!verified) throw new Error("QA preview could not be verified; server stopped. Do not sign in.");
    console.log("QA verified: Web 127.0.0.1:3000 → Supabase 127.0.0.1:57201. Fixture credentials are not passed to the Web server.");
    process.exitCode = await exit;
  } catch (error) {
    stop(); await exit.catch(() => {}); throw error;
  } finally { process.removeListener("SIGINT", stop); process.removeListener("SIGTERM", stop); }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => { console.error(error.code ? "Local QA launcher could not start; no credentials printed." : error.message); process.exitCode = 1; });
}

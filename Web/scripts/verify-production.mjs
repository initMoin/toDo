#!/usr/bin/env node

const origin = (process.env.TODO_WEB_ORIGIN ?? "https://do.yourtodo.today").replace(/\/$/, "");
const checks = [
  { path: "/", label: "Web root", validate: (response) => response.status === 200 },
  { path: "/handoff", label: "handoff route", validate: (response) => response.status === 200 },
  {
    path: "/.well-known/assetlinks.json",
    label: "Android association",
    validate: (response, body) => response.status === 200 && isJSON(response) && isJSONArray(body),
  },
  {
    path: "/.well-known/apple-app-site-association",
    label: "Apple association",
    validate: (response, body) => response.status === 200 && isJSON(response) && isJSONObject(body),
  },
];

let failed = false;
for (const check of checks) {
  try {
    const response = await fetch(`${origin}${check.path}`, { redirect: "manual", signal: AbortSignal.timeout(10_000) });
    const body = await response.text();
    const passed = check.validate(response, body);
    printResult(passed, check.label, `${response.status} ${response.headers.get("content-type") ?? ""}`.trim());
    if (!passed) failed = true;
  } catch (error) {
    failed = true;
    printResult(false, check.label, error instanceof Error ? error.message : "request failed");
  }
}

try {
  const response = await fetch(`${origin}/sw.js`, { redirect: "manual", signal: AbortSignal.timeout(10_000) });
  const body = await response.text();
  const passed = response.status === 200
    && body.includes("self.skipWaiting()")
    && body.includes("self.clients.claim()")
    && body.includes("function safeDestination(value)")
    && body.includes("url.origin !== self.location.origin");
  printResult(passed, "hardened service worker", `${response.status} ${body.length} bytes`);
  if (!passed) failed = true;
} catch (error) {
  failed = true;
  printResult(false, "hardened service worker", error instanceof Error ? error.message : "request failed");
}

if (failed) {
  console.error(`Production verification failed for ${origin}. Review the failed checks and backend compatibility; deployment requires a separately approved rollout.`);
  process.exitCode = 1;
} else {
  console.log(`Production verification passed for ${origin}.`);
}

function isJSON(response) {
  return /^application\/json\b/i.test(response.headers.get("content-type") ?? "");
}

function isJSONArray(body) {
  try {
    return Array.isArray(JSON.parse(body));
  } catch {
    return false;
  }
}

function isJSONObject(body) {
  try {
    const value = JSON.parse(body);
    return value !== null && typeof value === "object" && !Array.isArray(value);
  } catch {
    return false;
  }
}

function printResult(passed, label, detail) {
  console.log(`${passed ? "PASS" : "FAIL"}  ${label}: ${detail}`);
}

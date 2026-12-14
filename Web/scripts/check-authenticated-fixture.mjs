import { qaConfiguration } from "./start-local-qa.mjs";

const required = ["VITE_SUPABASE_URL", "VITE_SUPABASE_PUBLISHABLE_KEY", "TODO_E2E_USERNAME", "TODO_E2E_EMAIL", "TODO_E2E_PASSWORD", "TODO_E2E_TOTP_SECRET"];
const placeholders = new Set(["replace_with_test_username", "disposable-username", "disposable@example.com", "disposable-password", "BASE32-SETUP-KEY"]);
const invalid = required.filter((key) => !process.env[key]?.trim() || placeholders.has(process.env[key].trim()));
const isExpectedUrl = (value, expectedOrigin) => {
  try {
    const url = new URL(value);
    return url.origin === expectedOrigin && !url.username && !url.password && url.pathname === "/" && !url.search && !url.hash;
  } catch {
    return false;
  }
};
if (process.env.VITE_SUPABASE_URL && !isExpectedUrl(process.env.VITE_SUPABASE_URL.trim(), "http://127.0.0.1:57201")) {
  invalid.push("VITE_SUPABASE_URL (must point to the designated local QA API)");
}
const browserBaseUrl = process.env.PLAYWRIGHT_BASE_URL?.trim() || "http://127.0.0.1:3000";
if (!isExpectedUrl(browserBaseUrl, "http://127.0.0.1:3000")) invalid.push("PLAYWRIGHT_BASE_URL (must point to the designated local QA browser)");
if (isExpectedUrl(process.env.VITE_SUPABASE_URL?.trim(), "http://127.0.0.1:57201") && process.env.VITE_SUPABASE_PUBLISHABLE_KEY) {
  try { qaConfiguration(process.env); }
  catch { invalid.push("VITE_SUPABASE_PUBLISHABLE_KEY (must be a browser-safe local publishable or anon key)"); }
}
if (!invalid.length) {
  if (!/^[a-z0-9._]{3,30}$/.test(process.env.TODO_E2E_USERNAME.trim())) invalid.push("TODO_E2E_USERNAME");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(process.env.TODO_E2E_EMAIL.trim())) invalid.push("TODO_E2E_EMAIL");
  if (!/^[A-Z2-7]{16,128}=*$/.test(process.env.TODO_E2E_TOTP_SECRET.replace(/\s/g, "").toUpperCase())) invalid.push("TODO_E2E_TOTP_SECRET");
}
if (invalid.length) {
  console.error(`Authenticated checks cannot run. Fill these local fixture settings: ${invalid.join(", ")}.`);
  console.error("See docs/WebReleaseCompletion.md. Use a disposable entitled account and its Base32 TOTP setup secret. Credentials are never printed.");
  process.exitCode = 1;
} else {
  console.log("Disposable authenticated fixture is configured. Starting browser checks.");
}

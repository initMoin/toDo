import {
  createClient,
  type Provider,
  type Session,
  type SupabaseClient,
} from "@supabase/supabase-js";
import { AccountAdmission, admittedFetch } from "./accountAdmission";
import { PasswordSessionValidation } from "./passwordSignIn";

const supabaseURL = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabasePublishableKey = import.meta.env
  .VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

const transport: typeof fetch = (...args) => fetch(...args);
export const passwordSessionValidation = new PasswordSessionValidation();
export const accountAdmission = new AccountAdmission(async (scope) => {
  if (!supabaseURL || !supabasePublishableKey) throw new Error("Supabase is unavailable.");
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8_000);
  try {
    // Bypass only the client request gate for this authenticated, own-account
    // admission read. No account UUID or recovery action is sent in the body.
    const response = await transport(`${supabaseURL}/rest/v1/rpc/current_account_mfa_recovery_status`, {
      method: "POST",
      headers: { apikey: supabasePublishableKey, Authorization: `Bearer ${scope.token}`, "Content-Type": "application/json" },
      body: "{}",
      cache: "no-store",
      signal: controller.signal,
    });
    if (!response.ok) throw new Error("Account security could not be checked.");
    return await response.json();
  } finally { clearTimeout(timeout); }
});

export const supabaseConfiguration = {
  url: supabaseURL ?? "",
  publishableKey: supabasePublishableKey ?? "",
};

export const supabaseConfigured = Boolean(supabaseURL && supabasePublishableKey);

export const supabaseConfigurationIssue = !supabaseConfigured
  ? "Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY to Web/.env.local to connect local testing to Supabase."
  : null;

export const supabase: SupabaseClient | null = supabaseConfigured
  ? createClient(supabaseURL!, supabasePublishableKey!, {
      global: { fetch: admittedFetch(passwordSessionValidation.wrap(transport, supabaseURL!), accountAdmission, supabaseURL!) },
      auth: {
        autoRefreshToken: true,
        detectSessionInUrl: true,
        persistSession: true,
        experimental: {
          passkey: true,
        },
      },
    })
  : null;

export type WebProvider = Extract<Provider, "apple" | "google">;
export type WebSession = Session;

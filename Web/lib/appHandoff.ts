import { supabase } from "@/lib/supabase";

const HANDOFF_FUNCTION = "todo-auth-handoff";
const OPAQUE_VALUE_PATTERN = /^[A-Za-z0-9._~-]{16,256}$/;

export type AppHandoffStatus = "pending" | "approved" | "expired" | "cancelled";

export type AppHandoffStatusResponse = {
  status: AppHandoffStatus;
  exchange_code?: string;
};

type AppHandoffSession = {
  token_hash?: string;
  access_token?: string;
  refresh_token?: string;
};

export function isOpaqueHandoffValue(value: string | null | undefined): value is string {
  return Boolean(value && OPAQUE_VALUE_PATTERN.test(value));
}

export function safeHandoffReturnTo(value: string | null | undefined): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return "/";
  const origin = "https://do.yourtodo.today";
  const url = new URL(value, origin);
  if (url.origin !== origin || url.pathname.startsWith("//")) return "/";
  return `${url.pathname}${url.search}${url.hash}`;
}

export async function getAppHandoffStatus(requestID: string): Promise<AppHandoffStatusResponse> {
  return invokeHandoff<AppHandoffStatusResponse>({ action: "status", request_id: requestID });
}

export async function exchangeAppHandoff(code: string): Promise<void> {
  const response = await invoke<AppHandoffSession>({ action: "exchange", code });
  if (!supabase) throw new Error("Supabase is not configured for this Web build.");
  if (response.token_hash) {
    const { error } = await supabase.auth.verifyOtp({ token_hash: response.token_hash, type: "email" });
    if (error) throw error;
    return;
  }
  if (!response.access_token || !response.refresh_token) {
    throw new Error("The app handoff did not return a valid verification token.");
  }
  const { error } = await supabase.auth.setSession({
    access_token: response.access_token,
    refresh_token: response.refresh_token,
  });
  if (error) throw error;
}

export async function cancelAppHandoff(requestID: string): Promise<void> {
  await invoke<{ cancelled: boolean }>({ action: "cancel", request_id: requestID });
}

async function invoke<T>(body: Record<string, string>): Promise<T> {
  if (!supabase) throw new Error("Supabase is not configured for this Web build.");
  const { data, error } = await supabase.functions.invoke(HANDOFF_FUNCTION, { body });
  if (error) throw error;
  return data as T;
}

async function invokeHandoff<T>(body: Record<string, string>): Promise<T> {
  const response = await invoke<T>(body);
  return response;
}

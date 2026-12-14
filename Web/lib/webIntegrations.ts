import { supabase, supabaseConfiguration } from "@/lib/supabase";

const INTEGRATION_TIMEOUT_MS = 12_000;
const CLIPBOARD_TIMEOUT_MS = 2_000;

export type WebNotificationPreferencePatch = {
  web_reminders_enabled?: boolean;
  web_reminder_sound?: string;
  web_custom_sound_name?: string | null;
  web_completion_sound?: string;
  web_badge_policy?: string;
  web_snooze_options?: { minutes: number[]; hours: number[]; days: number[] };
};

export type WebNotificationPreferences = WebNotificationPreferencePatch & {
  web_reminders_enabled: boolean;
  web_reminder_sound: string;
  web_custom_sound_name: string | null;
  web_completion_sound: string;
  web_badge_policy: string;
  web_snooze_options: { minutes: number[]; hours: number[]; days: number[] };
};

export async function loadWebNotificationPreferences(userID: string): Promise<WebNotificationPreferences | null> {
  if (!supabase) throw new Error("Supabase is not configured for this local Web build.");
  const { data, error } = await supabase
    .from("notification_preferences")
    .select("web_reminders_enabled,web_reminder_sound,web_custom_sound_name,web_completion_sound,web_badge_policy,web_snooze_options")
    .eq("user_id", userID)
    .maybeSingle();
  if (error) throw error;
  return data as WebNotificationPreferences | null;
}

export async function saveWebNotificationPreferences(
  userID: string,
  patch: WebNotificationPreferencePatch,
): Promise<void> {
  if (!supabase) throw new Error("Supabase is not configured for this local Web build.");
  const { error } = await supabase
    .from("notification_preferences")
    .upsert({ user_id: userID, ...patch }, { onConflict: "user_id" });
  if (error) throw error;
}

export async function registerWebPushSubscription(userID: string): Promise<void> {
  if (!supabase) throw new Error("Supabase is not configured for this local Web build.");
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
    throw new Error("This browser does not support background Web Push.");
  }

  const vapidPublicKey = import.meta.env.VITE_WEB_PUSH_VAPID_PUBLIC_KEY as string | undefined;
  if (!vapidPublicKey) {
    throw new Error("Web Push is not configured for this Web build yet.");
  }

  const registration = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
  const readyRegistration = await navigator.serviceWorker.ready;
  let subscription = await readyRegistration.pushManager.getSubscription();
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: decodeBase64URL(vapidPublicKey),
    });
  }

  const { error } = await supabase
    .from("web_push_subscriptions")
    .upsert({
      user_id: userID,
      endpoint: subscription.endpoint,
      p256dh: encodeBase64URL(subscription.getKey("p256dh")),
      auth: encodeBase64URL(subscription.getKey("auth")),
      expiration_time: subscription.expirationTime,
      user_agent: navigator.userAgent,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
      is_active: true,
      last_seen_at: new Date().toISOString(),
    }, { onConflict: "user_id,endpoint" });
  if (error) throw error;
}

export async function unregisterWebPushSubscription(userID: string): Promise<void> {
  if (!supabase) throw new Error("Supabase is not configured for this local Web build.");
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
    throw new Error("This browser does not have a Web Push subscription to remove.");
  }

  // `ready` never resolves when a browser has no active worker. Use the
  // scoped lookup so disabling Push can always finish and clean up the server
  // row, even after the worker was removed by the browser.
  const registration = await navigator.serviceWorker.getRegistration("/");
  const subscription = registration
    ? await registration.pushManager.getSubscription()
    : null;
  if (subscription) {
    const { error } = await supabase
      .from("web_push_subscriptions")
      .update({ is_active: false, last_seen_at: new Date().toISOString() })
      .eq("user_id", userID)
      .eq("endpoint", subscription.endpoint);
    if (error) throw error;
    await subscription.unsubscribe();
    return;
  }

  const { error } = await supabase
    .from("web_push_subscriptions")
    .update({ is_active: false, last_seen_at: new Date().toISOString() })
    .eq("user_id", userID)
    .eq("is_active", true);
  if (error) throw error;
}

export async function hasRegisteredWebPushSubscription(userID: string): Promise<boolean> {
  if (!supabase) throw new Error("Supabase is not configured for this local Web build.");
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) return false;

  const registration = await navigator.serviceWorker.getRegistration("/");
  const subscription = registration
    ? await registration.pushManager.getSubscription()
    : null;
  if (!subscription) return false;

  const { data, error } = await supabase
    .from("web_push_subscriptions")
    .select("id")
    .eq("user_id", userID)
    .eq("endpoint", subscription.endpoint)
    .eq("is_active", true)
    .maybeSingle();
  if (error) throw error;
  return Boolean(data);
}

export async function createCalendarFeedURL(): Promise<string> {
  if (!supabase) throw new Error("Supabase is not configured for this local Web build.");
  const { data, error } = await withIntegrationTimeout(
    supabase.rpc("create_web_calendar_feed_token"),
    "The calendar feed request took too long. Try again.",
  );
  if (error) throw error;
  if (typeof data !== "string" || !data) throw new Error("The calendar feed could not be created.");
  return `${supabaseConfiguration.url}/functions/v1/todo-calendar-feed?token=${encodeURIComponent(data)}`;
}

export async function revokeCalendarFeed(): Promise<void> {
  if (!supabase) throw new Error("Supabase is not configured for this local Web build.");
  const { error } = await withIntegrationTimeout(
    supabase.rpc("revoke_web_calendar_feed"),
    "The calendar feed request took too long. Try again.",
  );
  if (error) throw error;
}

export async function copyTextToClipboard(value: string): Promise<void> {
  const clipboard = typeof navigator !== "undefined" ? navigator.clipboard : undefined;
  if (!clipboard || typeof clipboard.writeText !== "function") {
    throw new Error("Calendar Feed URL Copy Failed");
  }
  await withIntegrationTimeout(
    clipboard.writeText(value),
    "Calendar Feed URL Copy Failed",
    CLIPBOARD_TIMEOUT_MS,
  );
}

function withIntegrationTimeout<T>(promise: PromiseLike<T>, message: string, timeoutMs = INTEGRATION_TIMEOUT_MS): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timeoutID = window.setTimeout(() => reject(new Error(message)), timeoutMs);
    Promise.resolve(promise).then(
      (value) => {
        window.clearTimeout(timeoutID);
        resolve(value);
      },
      (error: unknown) => {
        window.clearTimeout(timeoutID);
        reject(error);
      },
    );
  });
}

function decodeBase64URL(value: string): ArrayBuffer {
  const padding = "=".repeat((4 - (value.length % 4)) % 4);
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/") + padding;
  const raw = window.atob(base64);
  const bytes = Uint8Array.from(raw, (character) => character.charCodeAt(0));
  const buffer = new ArrayBuffer(bytes.length);
  new Uint8Array(buffer).set(bytes);
  return buffer;
}

function encodeBase64URL(value: ArrayBuffer | null): string {
  if (!value) throw new Error("The browser did not return a Web Push encryption key.");
  const bytes = new Uint8Array(value);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return window.btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

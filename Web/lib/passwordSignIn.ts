export const PASSWORD_SIGN_IN_FAILURE = "Username, password, or authenticator code could not be verified.";
const UNAVAILABLE = "Sign-in is unavailable. Try again later.";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Credentials = { username: string; password: string; totpCode: string };
type Configuration = { url: string; publishableKey: string };
export type PasswordSession = { access_token: string; refresh_token: string; accountID: string };

/** Stop stale SDK user validation before setSession can persist a cancelled result. */
export class PasswordSessionValidation {
  private pending: { token: string; isCurrent: () => boolean; signal?: AbortSignal } | null = null;
  private timeoutMs: number;
  constructor(timeoutMs = 15_000) { this.timeoutMs = timeoutMs; }
  begin(token: string, isCurrent: () => boolean, signal?: AbortSignal) {
    const attempt = { token, isCurrent, signal };
    this.pending = attempt;
    return () => { if (this.pending === attempt) this.pending = null; };
  }
  wrap(transport: typeof fetch, projectURL: string): typeof fetch {
    return async (input, init) => {
      const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
      const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
      const attempt = url.origin === new URL(projectURL).origin && url.pathname === "/auth/v1/user" &&
        headers.get("authorization") === `Bearer ${this.pending?.token}` ? this.pending : null;
      const check = () => { if (attempt && !attempt.isCurrent()) throw new Error("Sign-in cancelled."); };
      check();
      if (!attempt) return transport(input, init);
      const controller = new AbortController();
      const cancel = () => controller.abort();
      const originalSignal = init?.signal ?? (input instanceof Request ? input.signal : undefined);
      const signals = [attempt.signal, originalSignal].filter((signal): signal is AbortSignal => Boolean(signal));
      signals.forEach((signal) => signal.addEventListener("abort", cancel, { once: true }));
      if (signals.some((signal) => signal.aborted)) controller.abort();
      const timer = setTimeout(cancel, this.timeoutMs);
      const cleanup = () => { clearTimeout(timer); signals.forEach((signal) => signal.removeEventListener("abort", cancel)); };
      let response: Response;
      try {
        response = await transport(input, { ...init, signal: controller.signal });
        check();
        if (controller.signal.aborted) throw new Error("Sign-in cancelled.");
      } catch (error) { cleanup(); throw error; }
      if (!response.body || [204, 205, 304].includes(response.status)) { cleanup(); return response; }
      const reader = response.body.getReader();
      return new Response(new ReadableStream({
        async pull(controller) {
          try {
            check();
            const part = await reader.read();
            check();
            if (part.done) { cleanup(); controller.close(); } else controller.enqueue(part.value);
          } catch (error) { cleanup(); void reader.cancel().catch(() => {}); controller.error(error); }
        },
        cancel: () => { cleanup(); return reader.cancel(); },
      }), { status: response.status, statusText: response.statusText, headers: response.headers });
    };
  }
}

/** Structural admission only. Supabase validates the token; decoded claims never authorize data. */
export function parsePasswordSession(value: unknown, now = Math.floor(Date.now() / 1000)): PasswordSession {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(UNAVAILABLE);
  const body = value as Record<string, unknown>;
  if (Object.keys(body).some((key) => !["access_token", "refresh_token"].includes(key)) ||
      typeof body.access_token !== "string" || body.access_token.length > 8192 ||
      typeof body.refresh_token !== "string" || !body.refresh_token || body.refresh_token.length > 8192) throw new Error(UNAVAILABLE);
  try {
    if (!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(body.access_token)) throw new Error();
    const part = body.access_token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const claims = JSON.parse(atob(part.padEnd(Math.ceil(part.length / 4) * 4, "=")));
    if (claims.aal !== "aal2" || typeof claims.sub !== "string" || !UUID.test(claims.sub) ||
        typeof claims.exp !== "number" || !Number.isFinite(claims.exp) || claims.exp <= now) throw new Error();
    return { access_token: body.access_token, refresh_token: body.refresh_token, accountID: claims.sub.toLowerCase() };
  } catch { throw new Error(UNAVAILABLE); }
}

/** Public bootstrap contract: no bearer, SDK headers, private email, retry or fallback. */
export async function requestPasswordSession(
  configuration: Configuration,
  credentials: Credentials,
  signal: AbortSignal,
  transport: typeof fetch = fetch,
): Promise<PasswordSession> {
  const username = credentials.username.trim().replace(/^@/, "").toLowerCase();
  if (!/^[a-z0-9._]{3,30}$/.test(username) || username.startsWith(".") || username.endsWith(".") ||
      !credentials.password || credentials.password.length > 128 || !/^\d{6}$/.test(credentials.totpCode)) {
    throw new Error(PASSWORD_SIGN_IN_FAILURE);
  }
  const project = new URL(configuration.url);
  if (project.username || project.password || project.search || project.hash || project.pathname !== "/" ||
      !(project.protocol === "https:" || (project.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(project.hostname))) ||
      !configuration.publishableKey) throw new Error(UNAVAILABLE);
  const controller = new AbortController();
  if (signal.aborted) throw new Error(UNAVAILABLE);
  const cancel = () => controller.abort();
  signal.addEventListener("abort", cancel, { once: true });
  if (signal.aborted) controller.abort();
  const timer = setTimeout(cancel, 15_000);
  try {
    const response = await transport(new URL("/functions/v1/username-password-sign-in", project), {
      method: "POST",
      headers: { apikey: configuration.publishableKey, "content-type": "application/json" },
      body: JSON.stringify({ username, password: credentials.password, totp_code: credentials.totpCode }),
      cache: "no-store", credentials: "omit", redirect: "error", signal: controller.signal,
    });
    if (controller.signal.aborted) throw new Error(UNAVAILABLE);
    if (!response.ok) {
      if (response.status === 429) throw new Error("Too many sign-in attempts. Wait before trying again.");
      throw new Error([400, 401, 403].includes(response.status) ? PASSWORD_SIGN_IN_FAILURE : UNAVAILABLE);
    }
    const text = await response.text();
    if (controller.signal.aborted || text.length > 16_384) throw new Error(UNAVAILABLE);
    let body: unknown;
    try { body = JSON.parse(text); } catch { throw new Error(UNAVAILABLE); }
    return parsePasswordSession(body);
  } catch (error) {
    if (error instanceof Error && [UNAVAILABLE, PASSWORD_SIGN_IN_FAILURE, "Too many sign-in attempts. Wait before trying again."].includes(error.message)) throw error;
    throw new Error(UNAVAILABLE);
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", cancel);
  }
}

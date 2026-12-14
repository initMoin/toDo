export type RecoveryDecision = "clear" | "locked" | "reauthenticate" | "unavailable";
export type AdmissionScope = Readonly<{ accountID: string; token: string; generation: number }>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Return a decision only; never retain backend operation metadata. */
export function recoveryDecision(value: unknown): RecoveryDecision {
  if (!value || typeof value !== "object" || Array.isArray(value)) return "unavailable";
  const record = value as Record<string, unknown>;
  if (!Object.prototype.hasOwnProperty.call(record, "locked") || !Object.prototype.hasOwnProperty.call(record, "state") ||
    Object.keys(record).some((key) => !["locked", "state", "operation_id", "started_at"].includes(key))) return "unavailable";
  if (record.locked === false && record.state === "none") {
    return record.operation_id == null && record.started_at == null ? "clear" : "unavailable";
  }
  if (record.locked !== true) return "unavailable";
  if (record.state === "reauthenticate") {
    return record.operation_id == null && record.started_at == null ? "reauthenticate" : "unavailable";
  }
  if (!["locked", "enrolling", "needs_support"].includes(String(record.state))) return "unavailable";
  if (typeof record.operation_id !== "string" || !UUID.test(record.operation_id)) return "unavailable";
  if (record.started_at != null && (typeof record.started_at !== "string" || !Number.isFinite(Date.parse(record.started_at)))) return "unavailable";
  return "locked";
}

export class AdmissionChangedError extends Error {
  constructor() { super("The signed-in account changed. Try again."); }
}

/** Browser presentation gate, not a substitute for server authorization. */
export class AccountAdmission {
  private scope: AdmissionScope | null = null;
  private generation = 0;
  private admitted = false;
  private checkedScope: AdmissionScope | null = null;
  private pending: { scope: AdmissionScope; promise: Promise<RecoveryDecision> } | null = null;
  private listeners = new Set<(decision: Exclude<RecoveryDecision, "clear">) => void>();
  private loadStatus: (scope: AdmissionScope) => Promise<unknown>;

  constructor(loadStatus: (scope: AdmissionScope) => Promise<unknown>) { this.loadStatus = loadStatus; }

  begin(accountID: string, token: string): AdmissionScope {
    this.invalidate();
    this.scope = { accountID: accountID.toLowerCase(), token, generation: this.generation };
    return this.scope;
  }

  invalidate() {
    this.generation += 1;
    this.scope = null;
    this.admitted = false;
    this.pending = null;
    this.checkedScope = null;
  }

  capture() { return this.scope; }
  isCurrent(scope: AdmissionScope | null): boolean { return Boolean(scope && scope === this.scope); }
  allow(scope: AdmissionScope) {
    if (!this.isCurrent(scope) || this.checkedScope !== scope) throw new AdmissionChangedError();
    this.admitted = true;
  }

  subscribe(listener: (decision: Exclude<RecoveryDecision, "clear">) => void) {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }

  async check(scope: AdmissionScope): Promise<RecoveryDecision> {
    if (!this.isCurrent(scope)) throw new AdmissionChangedError();
    if (this.pending?.scope === scope) return this.pending.promise;
    const promise = (async () => {
      let decision: RecoveryDecision;
      try { decision = recoveryDecision(await this.loadStatus(scope)); }
      catch { decision = "unavailable"; }
      if (!this.isCurrent(scope)) throw new AdmissionChangedError();
      this.checkedScope = decision === "clear" ? scope : null;
      if (decision !== "clear") {
        this.admitted = false;
        // Revoke the scope as well as permission so responses already in
        // flight cannot publish after another request discovers a lock.
        this.scope = null;
        this.generation += 1;
        for (const listener of this.listeners) listener(decision);
      }
      return decision;
    })();
    this.pending = { scope, promise };
    try { return await promise; }
    finally { if (this.pending?.promise === promise) this.pending = null; }
  }

  async requireDataAccess(token: string): Promise<AdmissionScope> {
    const scope = this.scope;
    if (!scope || !this.admitted || scope.token !== token) throw new AdmissionChangedError();
    if (await this.check(scope) !== "clear" || !this.admitted || !this.isCurrent(scope)) {
      throw new Error("Account security verification is required.");
    }
    return scope;
  }
}

/** Auth endpoints and the documented handoff bootstrap are not account data. */
export function accountScopedRequest(url: URL, projectURL: string): boolean {
  if (!projectURL || url.origin !== new URL(projectURL).origin) return false;
  return /^\/(rest|storage)\/v1(?:\/|$)/.test(url.pathname) ||
    (/^\/functions\/v1(?:\/|$)/.test(url.pathname) && url.pathname !== "/functions/v1/todo-auth-handoff");
}

export function admittedFetch(
  transport: typeof fetch,
  admission: AccountAdmission,
  projectURL: string,
): typeof fetch {
  return async (input, init) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url);
    if (url.origin === new URL(projectURL).origin && /^\/functions\/v1\/mfa-recovery(?:\/|$)/.test(url.pathname)) {
      throw new Error("Authenticator recovery is managed in native apps.");
    }
    if (url.origin === new URL(projectURL).origin && url.pathname === "/functions/v1/todo-auth-handoff") {
      const method = init?.method ?? (input instanceof Request ? input.method : "GET");
      const body = typeof init?.body === "string" ? init.body : input instanceof Request ? await input.clone().text() : "";
      let action: unknown;
      try { action = JSON.parse(body).action; } catch { /* Invalid bootstrap requests fail closed. */ }
      if (method !== "POST" || !["status", "exchange", "cancel"].includes(String(action))) throw new Error("This Web handoff action is unavailable.");
    }
    if (!accountScopedRequest(url, projectURL)) return transport(input, init);
    const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    const token = headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1] ?? "";
    const scope = await admission.requireDataAccess(token);
    const response = await transport(input, init);
    if (!admission.isCurrent(scope)) {
      void response.body?.cancel().catch(() => {});
      throw new AdmissionChangedError();
    }
    // No data can be published for protocol-level bodyless responses. Some
    // transports still expose a stream here; rebuilding a 204/205/304 with
    // that stream throws and turns successful mutations into SDK errors.
    if ([204, 205, 304].includes(response.status) || !response.body) return response;
    // fetch resolves at headers, not after the body. Keep SDK json/blob reads
    // guarded too when sign-out/restriction happens during a streamed response.
    const reader = response.body.getReader();
    const body = new ReadableStream<Uint8Array>({
      async pull(controller) {
        try {
          if (!admission.isCurrent(scope)) throw new AdmissionChangedError();
          const chunk = await reader.read();
          if (!admission.isCurrent(scope)) throw new AdmissionChangedError();
          if (chunk.done) controller.close();
          else controller.enqueue(chunk.value);
        } catch (error) {
          void reader.cancel().catch(() => {});
          controller.error(error);
        }
      },
      cancel: () => reader.cancel(),
    });
    return new Response(body, { status: response.status, statusText: response.statusText, headers: response.headers });
  };
}

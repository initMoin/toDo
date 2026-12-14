import assert from "node:assert/strict";
import test from "node:test";
import { AccountAdmission, AdmissionChangedError, admittedFetch, recoveryDecision } from "../lib/accountAdmission.ts";

const owner = "a1111111-1111-4111-8111-111111111111";
const peer = "b2222222-2222-4222-8222-222222222222";
const operation = "c3333333-3333-4333-8333-333333333333";
const origin = "https://synthetic.invalid";

test("successful bodyless mutations do not get rebuilt with a forbidden response body", async () => {
  const admission = new AccountAdmission(async () => ({ locked: false, state: "none" }));
  const scope = admission.begin(owner, "synthetic-token");
  await admission.check(scope); admission.allow(scope);
  for (const status of [204, 205, 304]) {
    const response = new Response(null, { status });
    Object.defineProperty(response, "body", { value: new ReadableStream({ start(controller) { controller.close(); } }) });
    const guarded = admittedFetch(async () => response, admission, origin);
    const result = await guarded(origin + "/rest/v1/todo_tags", {
      method: "DELETE", headers: { Authorization: "Bearer synthetic-token" },
    });
    assert.equal(result, response);
    assert.equal(await result.text(), "");
  }
});

test("only an explicit clear own-account Status with no operation admits data", () => {
  assert.equal(recoveryDecision({ locked: false, state: "none" }), "clear");
  for (const state of ["locked", "enrolling", "needs_support"]) {
    assert.equal(recoveryDecision({ locked: true, state, operation_id: operation }), "locked");
  }
  assert.equal(recoveryDecision({ locked: true, state: "reauthenticate" }), "reauthenticate");
  for (const value of [null, [], {}, "clear", { locked: "false", state: "none" },
    { locked: false, state: "enrolling" }, { locked: true, state: "none" },
    { locked: false, state: "none", operation_id: operation },
    { locked: false, state: "none", started_at: "2026-10-09T00:00:00Z" },
    { locked: false, state: "none", error: "Failure" },
    { locked: true, state: "locked" }, { locked: true, state: "locked", operation_id: "invalid" },
    { locked: true, state: "enrolling", operation_id: operation, started_at: "invalid" },
    { locked: true, state: "completing", operation_id: operation },
    { locked: true, state: "reauthenticate", operation_id: operation }]) {
    assert.equal(recoveryDecision(value), "unavailable");
  }
});

test("Status is necessary but does not bypass the resolver's MFA admission", async () => {
  const admission = new AccountAdmission(async () => ({ locked: false, state: "none" }));
  const scope = admission.begin(owner, "synthetic-token");
  assert.throws(() => admission.allow(scope), AdmissionChangedError);
  await admission.check(scope);
  await assert.rejects(admission.requireDataAccess(scope.token), AdmissionChangedError);
  admission.allow(scope);
  assert.equal(await admission.requireDataAccess(scope.token), scope);
  await assert.rejects(admission.requireDataAccess("other-token"), AdmissionChangedError);
});

test("concurrent Status requests deduplicate in flight, but clear results are not cached", async () => {
  let count = 0;
  let release!: (value: unknown) => void;
  const admission = new AccountAdmission(() => { count += 1; return new Promise((resolve) => { release = resolve; }); });
  const scope = admission.begin(owner, "synthetic-token");
  const first = admission.check(scope);
  const second = admission.check(scope);
  assert.equal(count, 1);
  release({ locked: false, state: "none" });
  assert.deepEqual(await Promise.all([first, second]), ["clear", "clear"]);
  const next = admission.check(scope);
  assert.equal(count, 2);
  release({ locked: false, state: "none" });
  await next;
});

test("delayed Status cannot admit or restrict a switched account", async () => {
  let release!: (value: unknown) => void;
  const admission = new AccountAdmission(() => new Promise((resolve) => { release = resolve; }));
  const decisions: string[] = [];
  admission.subscribe((decision) => decisions.push(decision));
  const old = admission.begin(owner, "old-token");
  const pending = admission.check(old);
  const rejected = assert.rejects(pending, AdmissionChangedError);
  const current = admission.begin(peer, "new-token");
  release({ locked: true, state: "enrolling", operation_id: operation });
  await rejected;
  assert.equal(admission.capture(), current);
  assert.deepEqual(decisions, []);
  assert.throws(() => admission.allow(old), AdmissionChangedError);
});

test("lock, epoch denial and failed Status block REST, Storage and destructive requests", async () => {
  for (const response of [{ locked: true, state: "locked", operation_id: operation }, { locked: true, state: "reauthenticate" }, null]) {
    let result: unknown = { locked: false, state: "none" };
    const admission = new AccountAdmission(async () => result);
    const scope = admission.begin(owner, "synthetic-token");
    await admission.check(scope); admission.allow(scope);
    result = response;
    let transports = 0;
    const guarded = admittedFetch(async () => { transports++; return new Response("{}"); }, admission, origin);
    for (const path of ["/rest/v1/profiles", "/storage/v1/object/profile-images/x", "/functions/v1/delete-account"]) {
      await assert.rejects(guarded(origin + path, { headers: { Authorization: "Bearer synthetic-token" } }));
    }
    assert.equal(transports, 0);
  }
  const admission = new AccountAdmission(async () => { throw new Error("Unavailable endpoint"); });
  assert.equal(await admission.check(admission.begin(owner, "synthetic-token")), "unavailable");
});

test("a response arriving after sign-out is discarded", async () => {
  const admission = new AccountAdmission(async () => ({ locked: false, state: "none" }));
  const scope = admission.begin(owner, "synthetic-token");
  await admission.check(scope); admission.allow(scope);
  let release!: (response: Response) => void;
  const guarded = admittedFetch(() => new Promise((resolve) => { release = resolve; }), admission, origin);
  const pending = guarded(origin + "/rest/v1/todos", { headers: { Authorization: "Bearer synthetic-token" } });
  await new Promise((resolve) => setTimeout(resolve, 0));
  const rejected = assert.rejects(pending, AdmissionChangedError);
  admission.invalidate();
  release(new Response("[]"));
  await rejected;
});

test("a response arriving after another request discovers a lock is discarded", async () => {
  let status: unknown = { locked: false, state: "none" };
  const admission = new AccountAdmission(async () => status);
  const scope = admission.begin(owner, "synthetic-token");
  await admission.check(scope); admission.allow(scope);
  let release!: (response: Response) => void;
  const guarded = admittedFetch(() => new Promise((resolve) => { release = resolve; }), admission, origin);
  const pending = guarded(origin + "/rest/v1/todos", { headers: { Authorization: "Bearer synthetic-token" } });
  await new Promise((resolve) => setTimeout(resolve, 0));
  const rejected = assert.rejects(pending, AdmissionChangedError);
  status = { locked: true, state: "enrolling", operation_id: operation };
  assert.equal(await admission.check(scope), "locked");
  release(new Response("[]"));
  await rejected;
});

test("only documented native-to-Web bootstrap actions bypass account data admission", async () => {
  const admission = new AccountAdmission(async () => null);
  let transports = 0;
  const guarded = admittedFetch(async () => { transports++; return new Response("{}"); }, admission, origin);
  for (const action of ["status", "exchange", "cancel"]) {
    await guarded(origin + "/functions/v1/todo-auth-handoff", { method: "POST", body: JSON.stringify({ action }) });
  }
  for (const action of ["begin", "complete", "approve", "create"]) {
    await assert.rejects(guarded(origin + "/functions/v1/todo-auth-handoff", { method: "POST", body: JSON.stringify({ action }) }));
    await assert.rejects(guarded(origin + "/functions/v1/mfa-recovery", { method: "POST", body: JSON.stringify({ action }) }));
  }
  assert.equal(transports, 3);
});

test("an SDK body read cannot finish after sign-out between headers and body", async () => {
  const admission = new AccountAdmission(async () => ({ locked: false, state: "none" }));
  const scope = admission.begin(owner, "synthetic-token");
  await admission.check(scope); admission.allow(scope);
  let stream!: ReadableStreamDefaultController<Uint8Array>;
  const guarded = admittedFetch(async () => new Response(new ReadableStream({ start(controller) { stream = controller; } })), admission, origin);
  const response = await guarded(origin + "/rest/v1/todos", { headers: { Authorization: "Bearer synthetic-token" } });
  const rejected = assert.rejects(response.json(), AdmissionChangedError);
  admission.invalidate();
  stream.enqueue(new TextEncoder().encode("[]"));
  stream.close();
  await rejected;
});

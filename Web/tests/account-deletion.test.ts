import assert from "node:assert/strict";
import test from "node:test";
import { accountDeletionConfirmed, deleteWebAccount } from "../lib/accountDeletion.ts";

const owner = "a1111111-1111-4111-8111-111111111111";

test("deletion completes only with literal server confirmation", () => {
  assert.equal(accountDeletionConfirmed({ deleted: true }), true);
  for (const result of [null, [], {}, { deleted: false }, { deleted: "true" }, { deleted: true, error: "failed" }, { deleted: true, pending: true }]) {
    assert.equal(accountDeletionConfirmed(result), false);
  }
});

test("deletion checks the owner and performs exactly one protected invocation", async () => {
  const calls: string[] = [];
  const client = {
    auth: { getSession: async () => ({ data: { session: { user: { id: owner } } }, error: null }) },
    functions: { invoke: async (name: string, options: { body: object }) => { calls.push(name); assert.deepEqual(options.body, {}); return { data: { deleted: true }, error: null }; } },
  };
  assert.equal(await deleteWebAccount(client, owner, () => true), true);
  assert.deepEqual(calls, ["delete-account"]);
  await assert.rejects(deleteWebAccount(client, "different-owner", () => true));
  assert.equal(calls.length, 1);
});

test("empty, false, error and network outcomes never complete or automatically retry", async () => {
  for (const result of [{ data: null, error: null }, { data: { deleted: false }, error: null }, { data: { deleted: true }, error: new Error("Failure") }, null]) {
    let calls = 0;
    const client = {
      auth: { getSession: async () => ({ data: { session: { user: { id: owner } } }, error: null }) },
      functions: { invoke: async () => { calls++; if (!result) throw new Error("Network failure"); return result; } },
    };
    await assert.rejects(deleteWebAccount(client, owner, () => true), /could not be confirmed/);
    assert.equal(calls, 1);
  }
});

test("a delayed deletion response does not complete for a switched account", async () => {
  let current = true;
  let release!: (value: { data: unknown; error: unknown }) => void;
  const client = {
    auth: { getSession: async () => ({ data: { session: { user: { id: owner } } }, error: null }) },
    functions: { invoke: () => new Promise<{ data: unknown; error: unknown }>((resolve) => { release = resolve; }) },
  };
  const pending = deleteWebAccount(client, owner, () => current);
  await new Promise((resolve) => setTimeout(resolve, 0));
  current = false;
  release({ data: { deleted: true }, error: null });
  assert.equal(await pending, false);
});

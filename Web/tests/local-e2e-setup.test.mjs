import assert from "node:assert/strict";
import test from "node:test";
import { localOnlyFetch, validateLocalStatus } from "../scripts/create-local-e2e-fixture.mjs";

const config = 'project_id = "todo-local-qa-20261014"';
const status = {
  API_URL: "http://127.0.0.1:57201", DB_URL: "postgresql://postgres:local@127.0.0.1:57202/postgres",
  PUBLISHABLE_KEY: "local-public", SERVICE_ROLE_KEY: "local-server",
};

test("privileged fixture setup rejects hosted URLs, the existing ToDo DB, and a different project", () => {
  assert.equal(validateLocalStatus(status, config).apiURL, status.API_URL);
  assert.throws(() => validateLocalStatus({ ...status, API_URL: "https://project.supabase.co" }, config));
  assert.throws(() => validateLocalStatus({ ...status, DB_URL: status.DB_URL.replace("57202", "54322") }, config));
  assert.throws(() => validateLocalStatus(status, 'project_id = "ToDo"'));
  assert.throws(() => validateLocalStatus({ ...status, API_URL: "http://secret@127.0.0.1:57201" }, config));
});

test("fixture transport blocks external requests before forwarding credentials and forbids redirects", async () => {
  const calls = [];
  const transport = localOnlyFetch(status.API_URL, async (input, options) => {
    calls.push({ input, options });
    return new Response("{}", { status: 200 });
  });
  assert.throws(() => transport("https://project.supabase.co/auth/v1/admin/users", { headers: { Authorization: "local-test" } }));
  assert.equal(calls.length, 0);
  await transport(`${status.API_URL}/auth/v1/admin/users`, { redirect: "follow" });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].options.redirect, "error");
});

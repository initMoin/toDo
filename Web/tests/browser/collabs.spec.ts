import { expect, test, type Page } from "@playwright/test";
import { mockRealtime } from "./realtimeMock";

const account = "a1111111-1111-4111-8111-111111111111";
const other = "a2222222-2222-4222-8222-222222222222";
const first = "c1111111-1111-4111-8111-111111111111";
const second = "c2222222-2222-4222-8222-222222222222";
type List = { id: string; name: string; owner_user_id: string };
type Invitation = { id: string; collab_id: string; inviter_user_id: string; invitee_email: string; invitee_user_id: string; role: string; status: string; created_at: string; expires_at: string };

async function fixture(page: Page, mode: "owner" | "member" | "readOnly" = "owner") {
  const now = Math.floor(Date.now() / 1000);
  const factor = { id: "f1111111-1111-4111-8111-111111111111", factor_type: "totp", status: "verified" };
  const user = { id: account, aud: "authenticated", role: "authenticated", email: "qa@example.test", email_confirmed_at: "2026-01-01T00:00:00Z", factors: [factor], app_metadata: { provider: "email", providers: ["email"] }, user_metadata: {}, identities: [], created_at: "2026-01-01T00:00:00Z" };
  const payload = Buffer.from(JSON.stringify({ sub: account, role: "authenticated", exp: now + 3600, aal: "aal2", amr: [{ method: "totp", timestamp: now }] })).toString("base64url");
  await page.addInitScript(({ user, payload, now }) => localStorage.setItem("sb-collabs-test-auth-token", JSON.stringify({ access_token: `eyJhbGciOiJIUzI1NiJ9.${payload}.c3ludGhldGlj`, refresh_token: "synthetic-refresh", expires_at: now + 3600, expires_in: 3600, token_type: "bearer", user })), { user, payload, now });
  const state = {
    lists: [{ id: first, name: "moin.shift() first", owner_user_id: mode === "member" ? other : account }] as List[],
    invitations: [] as Invitation[], people: [account, other], tasks: [] as Record<string, unknown>[],
    writes: [] as { path: string; body: Record<string, unknown> }[], failNext: false, readOnly: mode === "readOnly",
  };
  if (mode !== "member") state.lists.push({ id: second, name: "moin.shift() second", owner_user_id: account });
  else state.invitations.push({ id: second, collab_id: second, inviter_user_id: other, invitee_email: user.email, invitee_user_id: account, role: "user", status: "pending", created_at: "2026-01-01T00:00:00Z", expires_at: "2030-01-01T00:00:00Z" });
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await mockRealtime(page);
  await page.route("**/*", async route => {
    const request = route.request(), url = new URL(request.url());
    if (url.origin === "http://127.0.0.1:3004" || !["http:", "https:"].includes(url.protocol)) return route.continue();
    if (url.origin !== "https://collabs-test.invalid") throw new Error("Collab review blocked an external request.");
    const json = (body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    const path = url.pathname;
    if (path === "/auth/v1/user") return json(user);
    if (path === "/auth/v1/settings") return json({ passkeys_enabled: false });
    if (path.startsWith("/auth/v1/")) return json([]);
    if (path.endsWith("/current_account_mfa_recovery_status")) return json({ locked: false, state: "none" });
    if (path === "/rest/v1/profiles") return json({ id: account, username: "qa_collabs", account_setup_version: 2, avatar_path: null });
    if (path === "/rest/v1/current_account_entitlements") return json([{ account_id: account, entitlement_key: "todo_plus", status: state.readOnly ? "expired" : "active", access_mode: state.readOnly ? "read_only" : "full", expires_at: null, web_read_only_until: state.readOnly ? "2099-01-01T00:00:00Z" : null }]);
    if (path.endsWith("/current_collaboration_access")) return json({ accepted_outgoing_count: 1, outgoing_invitation_limit: null, has_unlimited_collaboration: true, can_send_invitation: true });
    const body: Record<string, unknown> = request.postData() ? request.postDataJSON() : {};
    const readRPCs = ["/collab_user_profiles_for_collab", "/collab_invitation_details"];
    if (request.method() !== "GET" && !readRPCs.some(p => path.endsWith(p))) {
      state.writes.push({ path, body });
      if (state.failNext) { state.failNext = false; return json({ message: "Synthetic permission denied", code: "42501" }, 403); }
    }
    if (path === "/rest/v1/collabs") {
      if (request.method() === "POST") { state.lists.push(body as List); return route.fulfill({ status: 201 }); }
      if (request.method() === "PATCH") {
        const item = state.lists.find(c => `eq.${c.id}` === url.searchParams.get("id"))!;
        Object.assign(item, body); return json(item);
      }
      const id = url.searchParams.get("id");
      return json(id ? state.lists.find(c => `eq.${c.id}` === id) : state.lists);
    }
    if (path === "/rest/v1/collab_invitations") return json(state.invitations);
    if (path.endsWith("/collab_invitation_details")) return json({ invitation_id: second, collab_id: second, collab_name: "moin.shift() invited", inviter_username: "qa_owner", status: "pending" });
    if (path.endsWith("/collab_user_profiles_for_collab")) return json(state.people.map((id, i) => ({ user_id: id, username: i ? "qa_member" : "qa_collabs", role: id === (mode === "member" ? other : account) ? "owner" : "user", collab_id: body.target_collab_id, avatar_path: null })));
    if (path.endsWith("/send_collab_invitation")) {
      const invite = { id: second, collab_id: String(body.target_collab_id), inviter_user_id: account, invitee_email: String(body.target_email), invitee_user_id: other, role: "user", status: "pending", created_at: "2026-01-01T00:00:00Z", expires_at: "2030-01-01T00:00:00Z" };
      state.invitations.push(invite); return json(invite);
    }
    if (path.endsWith("/cancel_collab_invitation")) { const invite = state.invitations[0]; invite.status = "canceled"; return json(invite); }
    if (path.endsWith("/accept_collab_invitation")) { const invite = state.invitations[0]; invite.status = "accepted"; state.lists.push({ id: second, name: "moin.shift() invited", owner_user_id: other }); return json(invite); }
    if (path.endsWith("/remove_collab_user")) { state.people = state.people.filter(id => id !== body.target_user_id); return json(null); }
    if (path === "/rest/v1/collab_users" && request.method() === "DELETE") { state.lists = state.lists.filter(c => `eq.${c.id}` !== url.searchParams.get("collab_id")); return route.fulfill({ status: 204 }); }
    if (path === "/rest/v1/todos") {
      if (request.method() === "POST") { state.tasks.push({ ...body, created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z" }); return route.fulfill({ status: 201 }); }
      const items = state.tasks.filter(t => !url.searchParams.has("id") || `eq.${t.id}` === url.searchParams.get("id"));
      return json(request.headers().accept?.includes("vnd.pgrst.object") ? items[0] : items);
    }
    return json([]);
  });
  return { state, errors };
}

test("owner selection uses ordinary keyboard buttons and exposes its pressed state", async ({ page, browserName }) => {
  const { errors } = await fixture(page);
  await page.goto("/account/collabs");
  const picker = page.getByRole("group", { name: "Your Collabs", exact: true });
  const a = picker.getByRole("button", { name: "moin.shift() first Owner" });
  const b = picker.getByRole("button", { name: "moin.shift() second Owner" });
  await expect(a).toHaveAttribute("aria-pressed", "true");
  await a.focus(); await a.press(browserName === "webkit" ? "Alt+Tab" : "Tab"); await expect(b).toBeFocused(); await b.press("Enter");
  await expect(b).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("heading", { name: "moin.shift() second", exact: true })).toBeVisible();
  await expect(page.locator(".collab-member-row")).toHaveCount(2);
  await b.press("Enter");
  await expect(page.locator(".collab-member-row")).toHaveCount(2);
  await expect(page.getByText("Loading members…", { exact: true })).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("owner invitation, cancellation and member removal follow confirmed responses", async ({ page }) => {
  const { state, errors } = await fixture(page);
  await page.goto("/account/collabs");
  await expect(page.getByRole("status")).toBeEmpty();
  await expect(page.getByRole("alert")).toBeEmpty();
  await page.getByLabel("Invite by email", { exact: true }).fill("new_member@example.test");
  await page.getByRole("button", { name: "Send invitation", exact: true }).focus();
  await page.getByRole("button", { name: "Send invitation", exact: true }).press("Enter");
  await expect(page.getByRole("status")).toHaveText("Invitation sent.");
  await expect(page.getByRole("status")).toHaveAttribute("aria-atomic", "true");
  await expect(page.getByLabel("Invite by email", { exact: true })).toBeFocused();
  expect(state.writes.at(-1)?.body).toMatchObject({ target_collab_id: first, target_email: "new_member@example.test" });
  await page.getByRole("button", { name: "Cancel invitation for new_member@example.test", exact: true }).click();
  await expect(page.locator(".collab-pending-row")).toHaveCount(0);
  await page.getByRole("button", { name: "Remove @qa_member", exact: true }).click();
  await expect(page.locator(".collab-member-row")).toHaveCount(1);
  expect(errors).toEqual([]);
});

test("a delayed invitation confirmation does not steal focus after the user moves away", async ({ page }) => {
  await fixture(page);
  let waiting = false;
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/rest/v1/rpc/send_collab_invitation", async route => {
    waiting = true; await gate; return route.fallback();
  });
  try {
    await page.goto("/account/collabs");
    await page.getByLabel("Invite by email", { exact: true }).fill("new_member@example.test");
    const send = page.getByRole("button", { name: "Send invitation", exact: true });
    await send.focus(); await send.press("Enter");
    await expect.poll(() => waiting).toBe(true);
    const elsewhere = page.getByRole("button", { name: "Create Collab", exact: true });
    await elsewhere.focus();
    release();
    await expect(page.getByRole("status")).toHaveText("Invitation sent.");
    await expect(elsewhere).toBeFocused();
  } finally { release(); }
});

test("member acceptance and leaving retain a valid remaining selection without owner controls", async ({ page }) => {
  const { state, errors } = await fixture(page, "member");
  await page.goto("/account/collabs");
  await page.getByRole("button", { name: "Accept invitation to moin.shift() invited", exact: true }).click();
  await expect(page.getByRole("button", { name: "Leave moin.shift() invited", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Rename |^Remove |^Send invitation$/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Leave moin.shift() invited", exact: true }).click();
  await expect(page.getByRole("heading", { name: "moin.shift() first", exact: true })).toBeVisible();
  expect(state.lists).toHaveLength(1); expect(errors).toEqual([]);
});

test("read-only access prevents mutation submissions, including a dispatched form submit", async ({ page }) => {
  const { state } = await fixture(page, "readOnly");
  await page.goto("/account/collabs");
  await expect(page.getByRole("button", { name: "Create Collab", exact: true })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Rename moin.shift() first", exact: true })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Remove @qa_member", exact: true })).toBeDisabled();
  await page.locator(".collab-invite-form").dispatchEvent("submit");
  expect(state.writes).toEqual([]);
});

test("server denial retains the prior name without claiming a successful rename", async ({ page }) => {
  const { state } = await fixture(page);
  await page.goto("/account/collabs");
  await page.getByRole("button", { name: "Rename moin.shift() first", exact: true }).click();
  await page.getByLabel("Collab name", { exact: true }).fill("moin.shift() rejected");
  state.failNext = true;
  await page.getByRole("button", { name: "Save Collab name", exact: true }).click();
  await expect(page.getByRole("alert")).toHaveText("That Collab change could not be saved.");
  await expect(page.getByRole("status")).toBeEmpty();
  expect(state.lists[0].name).toBe("moin.shift() first");
});

test("task capture sends the selected shared list through the normal save boundary", async ({ page }) => {
  const { state } = await fixture(page);
  await page.goto("/todos");
  await page.getByRole("button", { name: "Add a new to-do", exact: true }).click();
  const editor = page.locator(".todo-editor");
  await editor.getByRole("textbox", { name: "to-do", exact: true }).fill("moin.shift() shared capture");
  await editor.getByRole("combobox", { name: "Save to", exact: true }).selectOption(first);
  await editor.getByRole("button", { name: "Save to-do", exact: true }).click();
  await expect(editor).toHaveCount(0);
  expect(state.tasks).toHaveLength(1);
  expect(state.tasks[0]).toMatchObject({ user_id: account, collab_id: first, task: "moin.shift() shared capture" });
});

test("a refresh arriving before the confirmed save callback does not duplicate the task row", async ({ page }) => {
  const { state } = await fixture(page);
  const renderWarnings: string[] = [];
  page.on("console", message => {
    if (/same key|multiple renderers/.test(message.text())) renderWarnings.push(message.text());
  });
  let waiting = false;
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/rest/v1/todo_tags*", async route => {
    if (route.request().method() === "DELETE") { waiting = true; await gate; }
    return route.fallback();
  });
  try {
    await page.goto("/todos");
    await page.getByRole("button", { name: "Add a new to-do", exact: true }).click();
    const editor = page.locator(".todo-editor");
    await editor.getByRole("textbox", { name: "to-do", exact: true }).fill("moin.shift() refresh race");
    await editor.getByRole("button", { name: "Save to-do", exact: true }).click();
    await expect.poll(() => waiting).toBe(true);
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    const row = page.locator(".todo-row").filter({ hasText: "moin.shift() refresh race" });
    await expect(row).toHaveCount(1);
    await expect(editor).toBeVisible();
    release();
    await expect(editor).toHaveCount(0);
    await expect(row).toHaveCount(1);
    expect(state.tasks).toHaveLength(1);
    expect(renderWarnings).toEqual([]);
  } finally { release(); }
});

test("a form opened before entitlement expiry cannot submit after access becomes read-only", async ({ page }) => {
  const { state } = await fixture(page);
  await page.goto("/account/collabs");
  await page.getByRole("button", { name: "Rename moin.shift() first", exact: true }).click();
  await page.getByLabel("Collab name", { exact: true }).fill("moin.shift() must not save");
  state.readOnly = true;
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(page.getByRole("button", { name: "Save Collab name", exact: true })).toBeDisabled();
  await page.locator(".collab-rename-form").dispatchEvent("submit");
  expect(state.writes).toEqual([]);
});

import { createHash, createHmac, randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { expect, test, type Page } from "@playwright/test";
import { loadLocalStatus, localOnlyFetch, totp } from "../../scripts/create-local-e2e-fixture.mjs";

const username = process.env.TODO_E2E_USERNAME?.trim() ?? "";
const email = process.env.TODO_E2E_EMAIL?.trim() ?? "";
const password = process.env.TODO_E2E_PASSWORD ?? "";
const totpSecret = process.env.TODO_E2E_TOTP_SECRET?.trim() ?? "";
const hasAuthenticatedFixture = Boolean(username && email && password && totpSecret);
// Reuse only the owner session obtained through the real Web password/TOTP flow.
// Keep it in process memory (never a storage-state artifact) to respect the
// server's five-attempt username and thirty-attempt client windows.
let ownerSession: string | null = null;
const sessionKey = `sb-${new URL(process.env.VITE_SUPABASE_URL || "http://127.0.0.1:57201").hostname.split(".")[0]}-auth-token`;

test.use({ trace: "off", screenshot: "off", video: "off", actionTimeout: 10_000 });

test.describe("authenticated Web contract", () => {
  test.beforeEach(async ({ page, baseURL }) => {
    const allowed = new Set([new URL(baseURL!).origin, new URL(process.env.VITE_SUPABASE_URL!).origin]);
    await page.route("**/*", async (route) => {
      const url = new URL(route.request().url());
      if (["http:", "https:"].includes(url.protocol) && !allowed.has(url.origin)) {
        await route.abort("blockedbyclient");
        throw new Error("Authenticated test blocked an external request.");
      }
      await route.continue();
    });
  });
  test.skip(
    !hasAuthenticatedFixture,
    "Set the disposable TODO_E2E_USERNAME, TODO_E2E_EMAIL, TODO_E2E_PASSWORD, and TODO_E2E_TOTP_SECRET values to run authenticated checks.",
  );
  test("resolves password and TOTP sign-in into the entitled account", async ({ page }) => {
    const consoleErrors = collectConsoleErrors(page);
    await signInDisposableAccount(page);

    await expect(page.getByRole("heading", { name: "What matters now?" })).toBeVisible();
    await expect(page.getByText("toDō+ required", { exact: true })).toHaveCount(0);

    await page.goto("/todos");
    await expect(page.getByRole("heading", { name: "Active to-dos" })).toBeVisible();

    await page.goto("/account");
    await expect(page.getByRole("heading", { name: "Security" })).toBeVisible();
    await expect(page.getByText("Verified email", { exact: true })).toBeVisible();
    await expect(page.getByText("Authenticator app", { exact: true })).toBeVisible();
    await expect(page.getByText("Connected · Verified now", { exact: true })).toBeVisible();

    expect(consoleErrors, "authenticated routes should not emit browser runtime errors").toEqual([]);
  });

  test("Stats matches the account-owned dataset and updates after a second authenticated client completes a task", async ({ page, context }) => {
    test.setTimeout(150_000);
    const local = loadLocalStatus();
    const admin = localClient(local.apiURL, local.adminKey);
    const actors: LocalActor[] = [];
    const collabID = randomUUID();
    try {
      const owner = await temporaryActor(local, admin, actors);
      const collaborator = await temporaryActor(local, admin, actors);
      check(await owner.client.from("collabs").insert({ id: collabID, owner_user_id: owner.id, name: "moin.shift() Stats fixture" }), "Create isolated Stats Collab");
      check(await owner.client.rpc("send_collab_invitation", { target_collab_id: collabID, target_email: collaborator.email }), "Invite isolated Stats collaborator");
      const invitation = await owner.client.from("collab_invitations").select("id").eq("collab_id", collabID).eq("invitee_user_id", collaborator.id).single();
      check(invitation, "Read isolated Stats invitation");
      check(await collaborator.client.rpc("accept_collab_invitation", { target_invitation_id: invitation.data!.id }), "Accept isolated Stats invitation");

      const recent = new Date(Date.now() - 60_000).toISOString();
      const scheduledID = randomUUID();
      const completedID = randomUUID();
      const archivedID = randomUUID();
      const trashedID = randomUUID();
      check(await owner.client.from("todos").insert([
        { id: scheduledID, user_id: owner.id, collab_id: collabID, task: "Scheduled active", lifecycle_state: "active", is_done: false, due_at: recent, due_time_zone: "UTC", is_recurring: true, recurrence_unit: "days", recurrence_interval: 1, recurrence_mode: "continuous", recurrence_anchor_at: recent, completed_at: null, trashed_at: null },
        { id: randomUUID(), user_id: owner.id, collab_id: null, task: "Unscheduled active", lifecycle_state: "active", is_done: false, due_at: null, due_time_zone: null, is_recurring: false, recurrence_unit: null, recurrence_interval: null, recurrence_mode: null, recurrence_anchor_at: null, completed_at: null, trashed_at: null },
        { id: completedID, user_id: owner.id, collab_id: null, task: "Completed", lifecycle_state: "done", is_done: true, due_at: null, due_time_zone: null, is_recurring: false, recurrence_unit: null, recurrence_interval: null, recurrence_mode: null, recurrence_anchor_at: null, completed_at: recent, trashed_at: null },
        { id: archivedID, user_id: owner.id, collab_id: null, task: "Archived", lifecycle_state: "archived", is_done: false, due_at: null, due_time_zone: null, is_recurring: false, recurrence_unit: null, recurrence_interval: null, recurrence_mode: null, recurrence_anchor_at: null, completed_at: null, trashed_at: null },
        { id: trashedID, user_id: owner.id, collab_id: null, task: "Trashed", lifecycle_state: "trashed", is_done: false, due_at: null, due_time_zone: null, is_recurring: false, recurrence_unit: null, recurrence_interval: null, recurrence_mode: null, recurrence_anchor_at: null, completed_at: null, trashed_at: recent },
      ]), "Create isolated owner Stats records");
      check(await collaborator.client.from("todos").insert([
        { id: randomUUID(), user_id: collaborator.id, collab_id: collabID, task: "Collaborator active", lifecycle_state: "active", is_done: false, completed_at: null },
        { id: randomUUID(), user_id: collaborator.id, collab_id: collabID, task: "Collaborator done", lifecycle_state: "done", is_done: true, completed_at: recent },
      ]), "Create isolated collaborator records");
      check(await owner.client.from("nanodos").insert([
        { id: randomUUID(), todo_id: scheduledID, user_id: owner.id, task: "Active child", is_done: false },
        { id: randomUUID(), todo_id: completedID, user_id: owner.id, task: "Done child", is_done: true },
      ]), "Create isolated owner NanoDos");
      check(await collaborator.client.from("nanodos").insert({ id: randomUUID(), todo_id: scheduledID, user_id: collaborator.id, task: "Collaborator child", is_done: true }), "Create isolated collaborator NanoDo");
      const tagID = randomUUID();
      check(await owner.client.from("tags").insert({ id: tagID, user_id: owner.id, name: "stats_fixture_tag" }), "Create an isolated tag to link after the Stats view opens");

      const visibleTasks = await owner.client.from("todos").select("user_id");
      check(visibleTasks, "Verify real RLS exposes collaborator task records");
      expect(visibleTasks.data!.filter((row) => row.user_id === collaborator.id)).toHaveLength(2);
      await signInDisposableAccount(page, owner);
      let statsChannelJoined = false;
      page.on("websocket", (socket) => {
        const joins = new Set<string>();
        socket.on("framesent", ({ payload }) => {
          const wire = JSON.parse(String(payload));
          const [join, reference, topic, event] = Array.isArray(wire) ? wire : [wire.join_ref, wire.ref, wire.topic, wire.event];
          if (event === "phx_join" && topic.startsWith("realtime:todo-web-refresh-")) joins.add(`${join}/${reference}/${topic}`);
        });
        socket.on("framereceived", ({ payload }) => {
          const wire = JSON.parse(String(payload));
          const [join, reference, topic, event, result] = Array.isArray(wire) ? wire : [wire.join_ref, wire.ref, wire.topic, wire.event, wire.payload];
          if (event === "phx_reply" && joins.has(`${join}/${reference}/${topic}`) && result.status === "ok") statsChannelJoined = true;
        });
      });
      await page.goto("/stats");
      const value = (selector: string, name: string) => page.locator(selector).filter({ has: page.getByText(name, { exact: true }) }).locator("strong");
      const active = value(".stats-hero-metric", "Active");
      const done = value(".stats-hero-metric", "Done");
      await expect(active).toHaveText("2");
      await expect(done).toHaveText("1");
      await expect(value(".stats-focus-tile", "Scheduled")).toHaveText("50%");
      await expect(value(".stats-focus-tile", "Recurring")).toHaveText("1");
      await expect(value(".stats-progress-row", "Completion Rate")).toHaveText("25%");
      await expect(value(".stats-detail-row", "Top Tag")).toHaveText("No tag activity");
      await expect(value(".stats-progress-row", "NanoDo Completion")).toHaveText("50%");
      await expect(value(".stats-detail-row", "Average NanoDos")).toHaveText("1.0");
      await expect(page.locator('.stats-activity-cell[title^="1 completed on"]')).toHaveCount(1);

      await expect.poll(() => statsChannelJoined, { timeout: 20_000 }).toBe(true);
      check(await owner.client.from("todos").update({ lifecycle_state: "done", is_done: true, completed_at: recent }).eq("id", scheduledID).eq("user_id", owner.id), "Complete via independent authenticated client");
      await expect(active).toHaveText("1", { timeout: 20_000 });
      await expect(done).toHaveText("2");
      await expect(value(".stats-focus-tile", "Scheduled")).toHaveText("0%");
      await expect(value(".stats-progress-row", "Completion Rate")).toHaveText("50%");
      await expect(page.locator('.stats-activity-cell[title^="2 completed on"]')).toHaveCount(1);

      await context.setOffline(true);
      check(await owner.client.from("todos").update({ lifecycle_state: "active", is_done: false, completed_at: null }).eq("id", scheduledID).eq("user_id", owner.id), "Reopen via independent authenticated client while Web is offline");
      await context.setOffline(false);
      await page.evaluate(() => window.dispatchEvent(new Event("online")));
      await expect(active).toHaveText("2", { timeout: 20_000 });
      await expect(done).toHaveText("1");
      await expect(value(".stats-focus-tile", "Scheduled")).toHaveText("50%");
      check(await owner.client.from("todo_tags").insert({ todo_id: scheduledID, tag_id: tagID }), "Link the tag via the independent authenticated client");
      await expect(value(".stats-detail-row", "Top Tag")).toHaveText("#stats_fixture_tag · 1", { timeout: 45_000 });

      await context.setOffline(true);
      for (let batch = 0; batch < 2; batch++) {
        const extra = Array.from({ length: 500 }, (_, index) => ({
          id: randomUUID(), user_id: owner.id, task: `moin.shift() Stats pagination fixture ${batch * 500 + index}`,
          lifecycle_state: "active", is_done: false,
        }));
        check(await owner.client.from("todos").insert(extra), "Seed isolated records beyond the server page limit");
      }
      await context.setOffline(false);
      await page.evaluate(() => window.dispatchEvent(new Event("online")));
      await expect(active).toHaveText("1002", { timeout: 25_000 });
      await expect(done).toHaveText("1");
      await expect(value(".stats-detail-row", "Total toDōs")).toHaveText("1005");
    } finally {
      await context.setOffline(false).catch(() => {});
      for (const actor of actors) {
        check(await admin.from("todos").delete().eq("user_id", actor.id), "Clean isolated Stats records");
        check(await admin.from("tags").delete().eq("user_id", actor.id), "Clean isolated Stats tags");
      }
      if (actors[0]) check(await admin.from("collabs").delete().eq("id", collabID).eq("owner_user_id", actors[0].id), "Clean isolated Stats Collab");
      for (const actor of actors) {
        await actor.client.auth.signOut({ scope: "local" });
        check(await admin.auth.admin.deleteUser(actor.id), "Clean isolated Stats identity");
      }
    }
  });

  test("downloads a protected account export after recent MFA", async ({ page }) => {
    await signInDisposableAccount(page);
    await page.goto("/settings/data");

    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: "Export account data" }).click();
    const download = await downloadPromise;

    expect(download.suggestedFilename()).toMatch(/^todo-export-\d{4}-\d{2}-\d{2}\.json$/);
    const stream = await download.createReadStream();
    expect(stream, "the export should produce a readable JSON file").not.toBeNull();

    let contents = "";
    for await (const chunk of stream!) contents += chunk.toString();
    const exported = JSON.parse(contents) as Record<string, unknown>;
    expect(Array.isArray(exported.todos)).toBeTruthy();
    expect(Array.isArray(exported.nanoDos)).toBeTruthy();
    expect(Array.isArray(exported.tags)).toBeTruthy();
    expect(Array.isArray(exported.collabs)).toBeTruthy();
  });

  test("persists task attributes, edits and lifecycle changes and refreshes after reconnect", async ({ page, context }) => {
    test.setTimeout(90_000);
    const local = loadLocalStatus();
    const owner = await ownerActor(local);
    const marker = randomUUID();
    const title = `moin.shift() QA task ${marker}`;
    const tag = `qa_${marker}`;
    const writeIssues: string[] = [];
    const requestStages: string[] = [];
    page.on("response", async (response) => {
      const path = new URL(response.url()).pathname;
      if (!path.startsWith("/rest/v1/") || path.includes("/rpc/")) return;
      requestStages.push(`${response.request().method()} ${path} ${response.status()}`);
      if (response.status() < 400) return;
      const issue = await response.json().catch(() => ({}));
      writeIssues.push(`${new URL(response.url()).pathname}: HTTP ${response.status()}, ${issue.code}: ${issue.message}`);
    });
    let taskID: string | undefined;
    try {
      await page.addInitScript(() => {
        localStorage.setItem("todo.web.settings.v2", JSON.stringify({ tagsByDefault: true }));
      });
      await signInDisposableAccount(page);
      await page.goto("/todos");
      await page.getByRole("button", { name: "Add a new to-do", exact: true }).click();
      const editor = page.locator(".todo-editor");
      await editor.getByRole("textbox", { name: "to-do", exact: true }).fill(title);
      await editor.getByLabel("Due", { exact: true }).fill("2030-06-15T10:30");
      await editor.getByRole("combobox", { name: "Reminder", exact: true }).selectOption("due");
      await editor.getByLabel("Tags", { exact: true }).fill(tag);
      await editor.getByRole("textbox", { name: "Notes", exact: true }).fill("moin.shift() local QA notes");
      await editor.getByLabel("Repeat toDō", { exact: true }).check();
      await editor.getByLabel("Every", { exact: true }).fill("2");
      await editor.getByRole("combobox", { name: "Unit", exact: true }).selectOption("weeks");
      await editor.getByRole("button", { name: "Add NanoDo", exact: true }).click();
      await editor.getByLabel("NanoDo 1", { exact: true }).fill("moin.shift() local QA child");
      const saveResponse = page.waitForResponse((response) =>
        new URL(response.url()).pathname === "/rest/v1/todos" && response.request().method() === "POST");
      await editor.getByRole("button", { name: "Save to-do", exact: true }).click();
      const response = await saveResponse;
      const token = response.request().headers().authorization?.replace(/^Bearer /, "");
      const claims = JSON.parse(Buffer.from(token!.split(".")[1], "base64url").toString());
      expect(claims.aal, "Task writes must use the verified MFA session").toBe("aal2");
      expect(response.request().postDataJSON().user_id === claims.sub, "Task owner must match the authenticated account").toBe(true);
      if (!response.ok()) {
        const issue = await response.json();
        throw new Error(`Synthetic task insert rejected: HTTP ${response.status()}, ${issue.code}: ${issue.message}`);
      }
      await expect(editor).toHaveCount(0).catch((error) => {
        if (writeIssues.length) throw new Error(`Synthetic detail save rejected: ${writeIssues.join("; ")}`);
        throw new Error(`Synthetic detail save did not finish. Endpoint stages: ${requestStages.join("; ")}`, { cause: error });
      });
      const result = await owner.client.from("todos").select("*").eq("user_id", owner.id).eq("task", title).single();
      check(result, "Read newly created task");
      taskID = result.data!.id;
      expect(result.data).toMatchObject({ notes: "moin.shift() local QA notes", reminder_intent: "due",
        is_recurring: true, recurrence_interval: 2, recurrence_unit: "weeks" });
      expect(result.data!.due_at).toBeTruthy();
      await page.goto(`/todos/${taskID}`);
      await expect(page.getByRole("heading", { name: title, exact: true })).toBeVisible();
      await expect(page.locator(".detail-tags")).toContainText(tag);
      await expect(page.getByText("moin.shift() local QA child", { exact: true })).toBeVisible();
      await expect(page.getByText("moin.shift() local QA notes", { exact: true })).toBeVisible();
      await page.getByRole("button", { name: "Edit to-do", exact: true }).click();
      await page.locator(".todo-editor").getByRole("textbox", { name: "to-do", exact: true }).fill(`${title} edited`);
      await page.locator(".todo-editor").getByRole("textbox", { name: "Notes", exact: true }).fill("moin.shift() edited notes");
      await page.getByLabel("Repeat toDō", { exact: true }).uncheck();
      await page.getByRole("button", { name: "Update to-do", exact: true }).click();
      await expect(page.getByRole("heading", { name: `${title} edited`, exact: true })).toBeVisible();
      await page.reload();
      await expect(page.getByRole("heading", { name: `${title} edited`, exact: true })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Verify your account." })).toHaveCount(0);
      await context.setOffline(true);
      check(await owner.client.from("todos").update({ task: `${title} remote` }).eq("id", taskID).eq("user_id", owner.id), "Second-client update");
      await context.setOffline(false);
      await page.evaluate(() => window.dispatchEvent(new Event("online")));
      await expect(page.getByRole("heading", { name: `${title} remote`, exact: true })).toBeVisible({ timeout: 20_000 });
      await page.getByRole("button", { name: "Complete toDō", exact: true }).click();
      await expect(page.getByRole("button", { name: "Reopen toDō", exact: true })).toBeVisible();
      const done = await owner.client.from("todos").select("is_done,lifecycle_state,notes,is_recurring").eq("id", taskID).single();
      check(done, "Read completed task");
      // Apple models archive as its own lifecycle state, not is_done=true.
      expect(done.data).toMatchObject({ is_done: false, lifecycle_state: "archived", notes: "moin.shift() edited notes", is_recurring: false });
      await page.getByRole("button", { name: "Reopen toDō", exact: true }).click();
      await expect(page.getByRole("button", { name: "Complete toDō", exact: true })).toBeVisible();
      check(await owner.client.from("todos").update({ lifecycle_state: "trashed", trashed_at: new Date().toISOString() }).eq("id", taskID).eq("user_id", owner.id), "Trash fixture task");
      await page.goto("/settings/trash");
      const trashRow = page.locator(".settings-record-row").filter({ hasText: `${title} remote` });
      await expect(trashRow).toBeVisible();
      await trashRow.getByRole("button", { name: "Restore", exact: true }).click();
      await expect(trashRow).toHaveCount(0);
      await page.goto(`/todos/${taskID}`);
      await expect(page.getByRole("heading", { name: `${title} remote`, exact: true })).toBeVisible();
      check(await owner.client.from("todos").update({ lifecycle_state: "trashed", trashed_at: new Date().toISOString() }).eq("id", taskID).eq("user_id", owner.id), "Trash fixture for permanent-delete check");
      await page.goto("/settings/trash");
      page.once("dialog", (dialog) => dialog.accept());
      await page.getByRole("button", { name: `Delete ${title} remote permanently`, exact: true }).click();
      await expect(page.locator(".settings-record-row").filter({ hasText: `${title} remote` })).toHaveCount(0);
      const removed = await owner.client.from("todos").select("id").eq("id", taskID);
      check(removed, "Verify permanent task deletion");
      expect(removed.data).toEqual([]);
    } finally {
      await context.setOffline(false).catch(() => {});
      if (!taskID) {
        const pending = await owner.client.from("todos").select("id").eq("user_id", owner.id).eq("task", title).maybeSingle();
        check(pending, "Find partially created fixture task");
        taskID = pending.data?.id;
      }
      if (taskID) check(await owner.client.from("todos").delete().eq("id", taskID).eq("user_id", owner.id), "Clean fixture task");
      check(await owner.client.from("tags").delete().eq("user_id", owner.id).eq("name", tag), "Clean fixture tag");
      await owner.client.auth.signOut({ scope: "local" });
    }
  });

  test("confirms shared-list invitations, task assignment and revocation with real local RLS", async ({ page, browser, baseURL }) => {
    test.setTimeout(120_000);
    const local = loadLocalStatus();
    const admin = localClient(local.apiURL, local.adminKey);
    const owner = await ownerActor(local);
    const actors: LocalActor[] = [];
    const memberContext = await browser.newContext({ baseURL, serviceWorkers: "block" });
    const memberPage = await memberContext.newPage();
    const allowed = new Set([new URL(baseURL!).origin, local.apiURL]);
    await memberPage.route("**/*", async route => {
      const url = new URL(route.request().url());
      if (["http:", "https:"].includes(url.protocol) && !allowed.has(url.origin)) {
        await route.abort("blockedbyclient");
        throw new Error("Collab integration blocked an external request.");
      }
      await route.continue();
    });
    const name = `moin.shift() Collab QA ${randomUUID()}`;
    const task = `moin.shift() shared QA ${randomUUID()}`;
    let collabID: string | undefined;
    let taskID: string | undefined;
    try {
      const member = await temporaryActor(local, admin, actors);
      const outsider = await temporaryActor(local, admin, actors);
      await signInDisposableAccount(page);
      await page.goto("/account/collabs");
      await page.getByRole("button", { name: "Create Collab", exact: true }).first().click();
      await page.getByRole("textbox", { name: "Name", exact: true }).fill(name);
      await page.getByRole("button", { name: "Create", exact: true }).click();
      await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
      const collab = await owner.client.from("collabs").select("id").eq("owner_user_id", owner.id).eq("name", name).single();
      check(collab, "Read shared-list fixture"); collabID = collab.data!.id;
      await page.getByLabel("Invite by email", { exact: true }).fill(member.email);
      await page.getByRole("button", { name: "Send invitation", exact: true }).click();
      await expect(page.getByRole("status")).toHaveText("Invitation sent.");
      const invitation = await owner.client.from("collab_invitations").select("id").eq("collab_id", collabID).eq("invitee_user_id", member.id).single();
      check(invitation, "Read pending fixture invitation");
      const rejected = await outsider.client.rpc("accept_collab_invitation", { target_invitation_id: invitation.data!.id });
      expect(Boolean(rejected.error), "An unrelated UUID cannot accept another user's invitation").toBe(true);
      await signInDisposableAccount(memberPage, member);
      await memberPage.goto("/account/collabs");
      await memberPage.getByRole("button", { name: `Accept invitation to ${name}`, exact: true }).click();
      await expect(memberPage.getByRole("button", { name: `Leave ${name}`, exact: true })).toBeVisible();
      await expect(memberPage.getByRole("button", { name: `Rename ${name}`, exact: true })).toHaveCount(0);
      await page.reload();
      await expect(page.getByRole("button", { name: `Remove @${member.username}`, exact: true })).toBeVisible();
      await page.goto("/todos");
      await page.getByRole("button", { name: "Add a new to-do", exact: true }).click();
      const editor = page.locator(".todo-editor");
      await editor.getByRole("textbox", { name: "to-do", exact: true }).fill(task);
      await editor.getByRole("combobox", { name: "Save to", exact: true }).selectOption(collabID!);
      await editor.getByRole("button", { name: "Save to-do", exact: true }).click();
      await expect(editor).toHaveCount(0);
      const created = await owner.client.from("todos").select("id,user_id,collab_id").eq("task", task).eq("collab_id", collabID).single();
      check(created, "Read assigned task"); taskID = created.data!.id;
      expect(created.data!.user_id).toBe(owner.id);
      await memberPage.goto(`/todos/${taskID}`);
      await expect(memberPage.getByRole("heading", { name: task, exact: true })).toBeVisible();
      await memberPage.getByRole("button", { name: "Edit to-do", exact: true }).click();
      await memberPage.getByRole("textbox", { name: "Notes", exact: true }).fill("moin.shift() accepted member edit");
      await memberPage.getByRole("button", { name: "Update to-do", exact: true }).click();
      await expect(memberPage.locator(".todo-editor")).toHaveCount(0);
      const saved = await owner.client.from("todos").select("user_id,notes").eq("id", taskID).single();
      check(saved, "Read confirmed member edit");
      expect(saved.data).toMatchObject({ user_id: owner.id, notes: "moin.shift() accepted member edit" });
      const denied = await outsider.client.from("todos").select("id").eq("id", taskID);
      check(denied, "Outsider filtered read"); expect(denied.data).toEqual([]);
      const illegalRename = await member.client.from("collabs").update({ name: "moin.shift() unauthorized" }).eq("id", collabID).select("id");
      expect(Boolean(illegalRename.error) || illegalRename.data?.length === 0).toBe(true);
      const illegalWrite = await outsider.client.from("todos").update({ notes: "moin.shift() unauthorized" }).eq("id", taskID).select("id");
      expect(Boolean(illegalWrite.error) || illegalWrite.data?.length === 0).toBe(true);
      await page.goto("/account/collabs");
      await page.getByRole("button", { name: `Remove @${member.username}`, exact: true }).click();
      await expect(page.getByRole("button", { name: `Remove @${member.username}`, exact: true })).toHaveCount(0);
      const revoked = await member.client.from("todos").select("id").eq("id", taskID);
      check(revoked, "Revoked-member filtered read"); expect(revoked.data).toEqual([]);
      await memberPage.reload();
      await expect(memberPage.getByRole("heading", { name: task, exact: true })).toHaveCount(0);
    } finally {
      await memberContext.close();
      if (!collabID) {
        const found = await admin.from("collabs").select("id").eq("owner_user_id", owner.id).eq("name", name).maybeSingle();
        check(found, "Find partial shared-list fixture"); collabID = found.data?.id;
      }
      check(await admin.from("todos").delete().eq("user_id", owner.id).eq("task", task), "Clean shared task fixture");
      if (collabID) check(await admin.from("collabs").delete().eq("id", collabID).eq("owner_user_id", owner.id), "Clean shared-list fixture");
      for (const actor of actors) {
        await actor.client.auth.signOut({ scope: "local" });
        check(await admin.auth.admin.deleteUser(actor.id), "Clean shared-list account fixture");
      }
      await owner.client.auth.signOut({ scope: "local" });
    }
  });

  test("saves cropped private avatars and enforces owner, member, outsider and revoked-member access", async ({ page }) => {
    test.setTimeout(120_000);
    const local = loadLocalStatus();
    const admin = localClient(local.apiURL, local.adminKey);
    const owner = await ownerActor(local);
    const path = `${owner.id}/avatar.jpg`;
    const original = await owner.client.from("profiles").select("avatar_path,avatar_url").eq("id", owner.id).single();
    check(original, "Snapshot local avatar metadata");
    if (original.data!.avatar_path && original.data!.avatar_path !== path) throw new Error("Fixture has a noncanonical avatar; test refused.");
    const prior = await owner.client.storage.from("profile-images").download(path);
    if (prior.error && original.data!.avatar_path) throw new Error("Existing fixture image could not be preserved.");
    const priorBytes = prior.data ? new Uint8Array(await prior.data.arrayBuffer()) : null;
    const actors: LocalActor[] = [];
    const collabName = `moin.shift() QA ${randomUUID()}`;
    let collabID: string | undefined;
    let uploaded = false;
    try {
      const member = await temporaryActor(local, admin, actors);
      const outsider = await temporaryActor(local, admin, actors);
      await signInDisposableAccount(page);
      await page.goto("/account/collabs");
      await page.locator(".collabs-heading").getByRole("button", { name: "Create Collab", exact: true }).click();
      await page.getByRole("textbox", { name: "Name", exact: true }).fill(collabName);
      await page.getByRole("button", { name: "Create", exact: true }).click();
      await expect(page.getByRole("heading", { name: collabName, exact: true })).toBeVisible();
      const collab = await owner.client.from("collabs").select("id").eq("owner_user_id", owner.id).eq("name", collabName).single();
      check(collab, "Read browser-created Collab");
      collabID = collab.data!.id;
      check(await admin.from("collab_users").insert({ collab_id: collabID, user_id: member.id, role: "user", invited_by_user_id: owner.id }), "Create accepted-member fixture");
      await page.goto("/account/profile");
      const bytes = await readFile(new URL("../../public/brand/brand-plus-reference.jpg", import.meta.url));
      await page.locator('input[type="file"]').setInputFiles({ name: "qa-avatar.jpg", mimeType: "image/jpeg", buffer: bytes });
      const zoom = page.getByRole("slider", { name: "Zoom", exact: true });
      await expect(zoom).toBeEnabled();
      await zoom.focus();
      await zoom.press("End");
      await expect(zoom).toHaveValue("200");
      uploaded = true;
      await page.getByRole("button", { name: "Save profile image", exact: true }).click();
      await expect(page.getByRole("heading", { name: "Adjust image", exact: true })).toHaveCount(0);
      const image = page.locator(".profile-avatar img").first();
      await expect(image).toBeVisible();
      await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBe(512);
      const metadata = await owner.client.from("profiles").select("avatar_path,avatar_url").eq("id", owner.id).single();
      check(metadata, "Read saved private avatar metadata");
      expect(metadata.data).toEqual({ avatar_path: path, avatar_url: null });
      const saved = await owner.client.storage.from("profile-images").download(path);
      check(saved, "Owner private image download");
      const savedBytes = Buffer.from(await saved.data!.arrayBuffer());
      const expectedHash = createHash("sha256").update(savedBytes).digest("hex");
      await expect.poll(() => avatarHash(page)).toBe(expectedHash);
      await page.getByRole("link", { name: "Back to Account", exact: true }).click();
      await expect.poll(() => avatarHash(page)).toBe(expectedHash);
      await page.goto("/");
      await expect.poll(() => avatarHash(page)).toBe(expectedHash);
      const memberImage = await member.client.storage.from("profile-images").download(path);
      check(memberImage, "Accepted-member private image download");
      expect(Buffer.from(await memberImage.data!.arrayBuffer()).equals(savedBytes)).toBe(true);
      const outsiderRead = await outsider.client.storage.from("profile-images").download(path);
      expect(Boolean(outsiderRead.error) && !outsiderRead.data).toBe(true);
      for (const actor of [member, outsider]) {
        const replace = await actor.client.storage.from("profile-images").upload(path, bytes, { contentType: "image/jpeg", upsert: true });
        expect(Boolean(replace.error)).toBe(true);
        await actor.client.storage.from("profile-images").remove([path]);
        const unchanged = await owner.client.storage.from("profile-images").download(path);
        check(unchanged, "Verify unauthorized writes left owner image unchanged");
        expect(Buffer.from(await unchanged.data!.arrayBuffer()).equals(savedBytes)).toBe(true);
      }
      await page.goto("/account");
      const oldURL = await page.locator(".profile-avatar img").first().getAttribute("src");
      await page.getByRole("button", { name: "Sign Out", exact: true }).click();
      // This UI sign-out revokes the accepted owner session; later cases must
      // obtain a new real login instead of restoring its now-invalid tokens.
      ownerSession = null;
      await expect(page.locator(".profile-avatar img")).toHaveCount(0);
      expect(await page.evaluate(async (url) => { try { await fetch(url!); return false; } catch { return true; } }, oldURL)).toBe(true);
      await signInDisposableAccount(page, member);
      await page.goto("/account/collabs");
      const ownerRow = page.locator(".collab-member-row").filter({ hasText: `@${username}` });
      await expect(ownerRow.locator(".profile-avatar img")).toBeVisible();
      await expect.poll(() => avatarHash(page, ".collab-member-row")).toBe(expectedHash);
      check(await admin.from("collab_users").delete().eq("collab_id", collabID).eq("user_id", member.id), "Revoke temporary membership");
      const revoked = await member.client.storage.from("profile-images").download(path);
      expect(Boolean(revoked.error) && !revoked.data).toBe(true);
      await page.reload();
      await expect(page.locator(".collab-member-row")).toHaveCount(0);
      await page.goto("/account");
      await page.getByRole("button", { name: "Sign Out", exact: true }).click();
      await signInDisposableAccount(page, outsider);
      await expect(page.locator(".profile-avatar img")).toHaveCount(0);
      await page.goto("/account/collabs");
      await expect(page.locator(".collab-member-row")).toHaveCount(0);
    } finally {
      if (uploaded) {
        if (priorBytes) check(await owner.client.storage.from("profile-images").upload(path, priorBytes, { contentType: "image/jpeg", upsert: true }), "Restore fixture image");
        else check(await owner.client.storage.from("profile-images").remove([path]), "Remove temporary owner image");
        check(await owner.client.from("profiles").update(original.data!).eq("id", owner.id), "Restore avatar metadata");
      }
      if (!collabID) {
        const created = await admin.from("collabs").select("id").eq("owner_user_id", owner.id).eq("name", collabName).maybeSingle();
        check(created, "Find partially created fixture Collab");
        collabID = created.data?.id;
      }
      if (collabID) check(await admin.from("collabs").delete().eq("id", collabID).eq("owner_user_id", owner.id), "Clean temporary Collab");
      for (const actor of actors) {
        await actor.client.auth.signOut({ scope: "local" });
        check(await admin.auth.admin.deleteUser(actor.id), "Clean temporary QA account");
      }
      await owner.client.auth.signOut({ scope: "local" });
    }
  });

  for (const variant of ["active", "billingGrace", "expiredReadOnly", "revokedReadOnly", "pastReadOnly", "none", "legacy"] as const) {
    test(`real local entitlement: ${variant}`, async ({ page }) => {
      test.setTimeout(90_000);
      const local = loadLocalStatus();
      const admin = localClient(local.apiURL, local.adminKey);
      const actors: LocalActor[] = [];
      const taskID = randomUUID();
      let actor: LocalActor | undefined;
      try {
        actor = await temporaryActor(local, admin, actors);
        check(await actor.client.from("todos").insert({ id: taskID, user_id: actor.id, task: "moin.shift() entitlement fixture", lifecycle_state: "active", is_done: false }), "Create entitlement fixture task");
        check(await admin.from("account_entitlements").delete().eq("account_id", actor.id), "Set isolated fixture capability");
        const readOnly = variant === "expiredReadOnly" || variant === "revokedReadOnly";
        const denied = variant === "pastReadOnly" || variant === "none";
        if (variant !== "none") check(await admin.from("account_entitlements").insert({
          account_id: actor.id, entitlement_key: variant === "legacy" ? "legacy_3_1" : "todo_plus",
          source_kind: "support", source_id: "local-web-entitlement-qa",
          status: variant === "billingGrace" ? "grace" : variant === "revokedReadOnly" ? "revoked" : readOnly || denied ? "expired" : "active",
          expires_at: new Date(Date.now() + (readOnly || denied ? -86_400_000 : 86_400_000)).toISOString(),
          web_read_only_until: readOnly ? new Date(Date.now() + 86_400_000).toISOString() : denied ? new Date(Date.now() - 86_400_000).toISOString() : null,
        }), "Apply isolated fixture capability");
        const writes: string[] = [];
        page.on("request", (request) => {
          const path = new URL(request.url()).pathname;
          if (["POST", "PATCH", "PUT", "DELETE"].includes(request.method()) && path.startsWith("/rest/v1/") && !path.includes("/rpc/")) writes.push(path);
          if (path.startsWith("/storage/") && request.method() !== "GET") writes.push(path);
          if (/\/rpc\/(create_web_calendar_feed_token|revoke_web_calendar_feed)$/.test(path)) writes.push(path);
        });
        await signInDisposableAccount(page, actor, denied ? "toDō+ required" : "What matters now?");
        if (denied) {
          for (const path of ["/", "/settings", "/account", `/todos/${taskID}`]) {
            await page.goto(path);
            await expect(page.getByRole("heading", { name: "toDō+ required", exact: true })).toBeVisible();
            await expect(page.getByRole("button")).toHaveCount(1);
            await expect(page.getByRole("button", { name: "Log out", exact: true })).toBeVisible();
            await expect(page.getByRole("link")).toHaveCount(0);
          }
        } else {
          await page.goto("/todos");
          const create = page.getByRole("button", { name: "Add a new to-do", exact: true });
          if (readOnly) {
            await page.goto("/");
            await expect(page.getByRole("button", { name: "New to-do", exact: true })).toBeDisabled();
            await page.goto("/todos");
            await expect(page.locator(".web-access-banner")).toBeVisible();
            await expect(create).toBeDisabled();
            await page.goto(`/todos/${taskID}`);
            await expect(page.getByRole("heading", { name: "moin.shift() entitlement fixture", exact: true })).toBeVisible();
            await expect(page.getByRole("button", { name: "Edit to-do", exact: true })).toBeDisabled();
            await expect(page.getByRole("button", { name: "Complete toDō", exact: true })).toBeDisabled();
            await page.goto("/settings/tags");
            await expect(page.getByRole("button", { name: "Add tag", exact: true })).toBeDisabled();
            await page.goto("/settings/data");
            await expect(page.getByRole("button", { name: "Reset toDō Data", exact: true })).toBeDisabled();
            await expect(page.getByRole("button", { name: "Delete Account", exact: true })).toBeDisabled();
            await page.goto("/settings/notifications");
            await expect(page.getByRole("button", { name: /Allow reminder alerts|Refresh permission/ })).toBeDisabled();
            await page.goto("/settings/behavior");
            await expect(page.getByRole("switch", { name: /Add Due toDōs to Calendar/ })).toBeDisabled();
            await page.goto("/account/profile");
            await expect(page.getByRole("button", { name: "Choose profile image", exact: true })).toBeDisabled();
            await page.goto("/account");
            await expect(page.getByRole("button", { name: "New Collab", exact: true })).toBeDisabled();
          } else {
            await expect(create).toBeEnabled();
            await expect(page.locator(".web-access-banner")).toHaveCount(0);
            if (variant === "active") {
              await create.click();
              await page.getByRole("textbox", { name: "to-do", exact: true }).fill("Unsaved entitlement transition");
              check(await admin.from("account_entitlements").update({ status: "expired", expires_at: new Date(Date.now() - 1000).toISOString(), web_read_only_until: new Date(Date.now() + 86_400_000).toISOString() }).eq("account_id", actor.id), "Expire isolated active entitlement");
              await page.evaluate(() => window.dispatchEvent(new Event("focus")));
              await expect(page.locator(".web-access-banner")).toBeVisible();
              await expect(create).toBeDisabled();
              await expect(page.locator(".todo-editor")).toHaveCount(0);
              check(await admin.from("account_entitlements").update({ status: "active", expires_at: new Date(Date.now() + 86_400_000).toISOString(), web_read_only_until: null }).eq("account_id", actor.id), "Renew isolated entitlement");
              await page.evaluate(() => window.dispatchEvent(new Event("online")));
              await expect(create).toBeEnabled();
              await expect(page.locator(".web-access-banner")).toHaveCount(0);
            }
          }
        }
        expect(writes, "Browsing restricted controls must not mutate account data").toEqual([]);
        const preserved = await actor.client.from("todos").select("task").eq("id", taskID).single();
        check(preserved, "Read preserved fixture task");
        expect(preserved.data!.task).toBe("moin.shift() entitlement fixture");
      } finally {
        for (const fixture of actors) {
          check(await admin.from("todos").delete().eq("id", taskID).eq("user_id", fixture.id), "Clean entitlement fixture task");
          check(await admin.auth.admin.deleteUser(fixture.id), "Clean entitlement fixture account");
        }
      }
    });
  }

  for (const zone of ["America/Chicago", "Asia/Kolkata"]) {
    test.describe(`schedule in ${zone}`, () => {
      test.use({ timezoneId: zone });
      test("preserves due instants, finite/continuous metadata and clearing", async ({ page }) => {
        test.setTimeout(90_000);
        const local = loadLocalStatus();
        const admin = localClient(local.apiURL, local.adminKey);
        const actors: LocalActor[] = [];
        const title = `moin.shift() schedule ${randomUUID()}`;
        try {
          const actor = await temporaryActor(local, admin, actors);
          await signInDisposableAccount(page, actor);
          const browserZone = await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
          await page.goto("/todos");
          await page.getByRole("button", { name: "Add a new to-do", exact: true }).click();
          await page.getByRole("textbox", { name: "to-do", exact: true }).fill(title);
          await expect(page.getByLabel("Repeat toDō", { exact: true })).toBeDisabled();
          await page.getByLabel("Due", { exact: true }).fill("2032-02-29T09:15");
          await page.getByLabel("Repeat toDō", { exact: true }).check();
          await page.getByRole("combobox", { name: "Unit", exact: true }).selectOption("months");
          await page.getByRole("combobox", { name: "Mode", exact: true }).selectOption("finite");
          await page.getByLabel("Count", { exact: true }).fill("3");
          await page.getByRole("button", { name: "Save to-do", exact: true }).click();
          await expect(page.locator(".todo-editor")).toHaveCount(0);
          const saved = await actor.client.from("todos").select("*").eq("user_id", actor.id).eq("task", title).single();
          check(saved, "Read schedule fixture");
          const due = zone === "America/Chicago" ? "2032-02-29T15:15:00.000Z" : "2032-02-29T03:45:00.000Z";
          expect(new Date(saved.data!.due_at).toISOString()).toBe(due);
          expect(new Date(saved.data!.recurrence_anchor_at).toISOString()).toBe(due);
          expect(saved.data).toMatchObject({ due_time_zone: browserZone, recurrence_count: 3, recurrence_mode: "finite", recurrence_unit: "months" });
          await page.goto(`/todos/${saved.data!.id}`);
          await page.getByRole("button", { name: "Edit to-do", exact: true }).click();
          await expect(page.getByLabel("Due", { exact: true })).toHaveValue("2032-02-29T09:15");
          await page.getByRole("combobox", { name: "Mode", exact: true }).selectOption("continuous");
          await page.getByRole("button", { name: "Update to-do", exact: true }).click();
          await expect(page.locator(".todo-editor")).toHaveCount(0);
          const continuous = await actor.client.from("todos").select("*").eq("id", saved.data!.id).single();
          check(continuous, "Read continuous fixture");
          expect(new Date(continuous.data!.due_at).toISOString()).toBe(due);
          expect(continuous.data).toMatchObject({ due_time_zone: browserZone, recurrence_count: null, recurrence_mode: "continuous" });
          await page.getByRole("button", { name: "Edit to-do", exact: true }).click();
          await page.getByLabel("Due", { exact: true }).fill("");
          await expect(page.getByLabel("Repeat toDō", { exact: true })).toBeDisabled();
          await page.getByRole("button", { name: "Update to-do", exact: true }).click();
          await expect(page.locator(".todo-editor")).toHaveCount(0);
          const cleared = await actor.client.from("todos").select("*").eq("id", saved.data!.id).single();
          check(cleared, "Read cleared schedule");
          expect(cleared.data).toMatchObject({ due_at: null, due_time_zone: null, is_recurring: false, recurrence_unit: null,
            recurrence_interval: null, recurrence_count: null, recurrence_mode: null, recurrence_anchor_at: null, recurrence_end_at: null });
        } finally {
          for (const fixture of actors) {
            check(await admin.from("todos").delete().eq("user_id", fixture.id), "Clean schedule fixture tasks");
            check(await admin.auth.admin.deleteUser(fixture.id), "Clean schedule fixture account");
          }
        }
      });
    });
  }
});

type LocalConfig = ReturnType<typeof loadLocalStatus>;
type LocalActor = { id: string; username: string; email: string; password: string; totpSecret: string; client: SupabaseClient };

function check(result: { error: unknown }, stage: string) {
  if (result.error) throw new Error(`${stage} failed; sensitive response omitted.`);
}

function localClient(url: string, key: string) {
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: localOnlyFetch(url) },
  });
}

async function ownerActor(local: LocalConfig): Promise<LocalActor> {
  const client = localClient(local.apiURL, local.publicKey);
  const signedIn = await client.auth.signInWithPassword({ email, password });
  check(signedIn, "Local fixture sign-in");
  const factors = await client.auth.mfa.listFactors();
  check(factors, "Read fixture factor");
  const factor = factors.data!.totp.find((item) => item.status === "verified");
  if (!factor) throw new Error("Local fixture has no verified factor.");
  check(await client.auth.mfa.challengeAndVerify({ factorId: factor.id, code: totp(totpSecret) }), "Verify local fixture TOTP");
  return { id: signedIn.data.user!.id, username, email, password, totpSecret, client };
}

async function temporaryActor(local: LocalConfig, admin: SupabaseClient, cleanup: LocalActor[]): Promise<LocalActor> {
  const actorName = `qa_${randomBytes(6).toString("hex")}`;
  const credentials = { username: actorName, email: `${actorName}@example.test`, password: randomBytes(30).toString("base64url") };
  const created = await admin.auth.admin.createUser({ email: credentials.email, password: credentials.password, email_confirm: true });
  check(created, "Create temporary local identity");
  const client = localClient(local.apiURL, local.publicKey);
  const actor = { id: created.data.user!.id, ...credentials, client, totpSecret: "" };
  cleanup.push(actor);
  check(await client.auth.signInWithPassword(credentials), "Sign in temporary local identity");
  check(await client.rpc("claim_account_username", { requested_username: actorName }), "Claim temporary local username");
  const factor = await client.auth.mfa.enroll({ factorType: "totp", friendlyName: "moin.shift() local integration" });
  check(factor, "Enroll temporary fixture TOTP");
  actor.totpSecret = factor.data!.totp.secret;
  check(await client.auth.mfa.challengeAndVerify({ factorId: factor.data!.id, code: totp(actor.totpSecret) }), "Verify temporary fixture TOTP");
  check(await admin.from("account_entitlements").insert({
    account_id: actor.id, entitlement_key: "todo_plus", source_kind: "support",
    source_id: "local-web-integration", status: "active",
    expires_at: new Date(Date.now() + 86_400_000).toISOString(),
  }), "Create temporary local entitlement");
  return actor;
}

async function avatarHash(page: Page, prefix = "") {
  const image = page.locator(`${prefix} .profile-avatar img`).first();
  if (!await image.count()) return null;
  return image.evaluate(async (element: HTMLImageElement) => {
    const bytes = await (await fetch(element.src)).arrayBuffer();
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, "0")).join("");
  });
}

async function signInDisposableAccount(page: Page, credentials = { username, email, password, totpSecret }, heading = "What matters now?") {
  if (credentials.username === username && ownerSession) {
    await page.addInitScript(({ key, value }) => {
      if (sessionStorage.getItem("todo.qa.owner-restored")) return;
      localStorage.setItem(key, value);
      sessionStorage.setItem("todo.qa.owner-restored", "yes");
    }, { key: sessionKey, value: ownerSession });
    await page.goto("/");
    await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible({ timeout: 20_000 });
    return;
  }
  await page.goto("/");
  await page.getByLabel("Username").fill(credentials.username);
  await page.getByRole("button", { name: "Move forward to sign-in options" }).click();
  await page.getByRole("button", { name: "Use password", exact: true }).click();
  await page.getByLabel("Password").fill(credentials.password);
  await page.getByLabel("Authenticator code", { exact: true }).fill(currentTOTP(credentials.totpSecret));
  await page.locator(".sign-in-email-form").getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible({ timeout: 20_000 });
  if (credentials.username === username) {
    ownerSession = await page.evaluate((key) => localStorage.getItem(key), sessionKey);
    if (!ownerSession) throw new Error("Verified owner session was not persisted by the SDK.");
  }
}

function collectConsoleErrors(page: Page) {
  const messages: string[] = [];
  page.on("response", (response) => {
    if (response.status() >= 400) messages.push(`HTTP ${response.status()} ${new URL(response.url()).pathname}`);
  });
  page.on("console", (message) => {
    if (message.type() === "error") messages.push(message.text());
  });
  return messages;
}

function currentTOTP(secret: string, now = Date.now()) {
  const key = decodeBase32(secret);
  const counter = BigInt(Math.floor(now / 30_000));
  const counterBytes = Buffer.alloc(8);
  counterBytes.writeBigUInt64BE(counter);
  const digest = createHmac("sha1", key).update(counterBytes).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary = (
    ((digest[offset] & 0x7f) << 24)
    | (digest[offset + 1] << 16)
    | (digest[offset + 2] << 8)
    | digest[offset + 3]
  );
  return String(binary % 1_000_000).padStart(6, "0");
}

function decodeBase32(value: string) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const normalized = value.toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = "";
  for (const character of normalized) {
    const index = alphabet.indexOf(character);
    if (index < 0) throw new Error("The disposable-account TOTP secret is not valid Base32.");
    bits += index.toString(2).padStart(5, "0");
  }

  const bytes: number[] = [];
  for (let index = 0; index + 8 <= bits.length; index += 8) {
    bytes.push(Number.parseInt(bits.slice(index, index + 8), 2));
  }
  return Buffer.from(bytes);
}

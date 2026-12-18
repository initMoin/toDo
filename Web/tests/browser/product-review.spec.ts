import { expect, test, type Locator, type Page } from "@playwright/test";
import { mockRealtime } from "./realtimeMock";

const runtimeErrors = new WeakMap<Page, string[]>();
test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  runtimeErrors.set(page, errors);
  page.on("pageerror", (error) => errors.push(error.message));
});
test.afterEach(async ({ page }) => {
  expect(runtimeErrors.get(page), "Routes must not produce browser runtime errors").toEqual([]);
});

const accountID = "b1111111-1111-4111-8111-111111111111";
const taskID = "d1111111-1111-4111-8111-111111111111";
const task = "moin.shift() long readable task — ".repeat(8);

async function fixture(page: Page, mode: "full" | "paused" | "error" | "signedOut" = "full", dueAt = "2032-02-29T15:15:00Z") {
  const now = Math.floor(Date.now() / 1000);
  const factor = { id: "f1111111-1111-4111-8111-111111111111", factor_type: "totp", status: "verified", created_at: "2026-01-01T00:00:00Z" };
  const user = { id: accountID, aud: "authenticated", role: "authenticated", email: "fixture@example.test", email_confirmed_at: "2026-01-01T00:00:00Z", factors: [factor], app_metadata: { provider: "email", providers: ["email"] }, user_metadata: {}, identities: [], created_at: "2026-01-01T00:00:00Z" };
  const payload = Buffer.from(JSON.stringify({ sub: accountID, role: "authenticated", exp: now + 3600, aal: "aal2", amr: [{ method: "totp", timestamp: now }] })).toString("base64url");
  const session = { access_token: `eyJhbGciOiJIUzI1NiJ9.${payload}.synthetic-signature`, refresh_token: "synthetic-review-refresh", expires_in: 3600, expires_at: now + 3600, token_type: "bearer", user };
  await page.addInitScript(({ session, signedOut }) => {
    if (!signedOut) localStorage.setItem("sb-web-review-test-auth-token", JSON.stringify(session));
  }, { session, signedOut: mode === "signedOut" });
  const reads: string[] = [];
  await mockRealtime(page);
  await page.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === "http://127.0.0.1:3003" || !["http:", "https:"].includes(url.protocol)) return route.continue();
    if (url.origin !== "https://web-review-test.invalid") throw new Error("Review blocked an external request.");
    const json = (body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
    if (url.pathname === "/auth/v1/user") return json(user);
    if (url.pathname === "/auth/v1/settings") return json({ passkeys_enabled: false });
    if (url.pathname.startsWith("/auth/v1/")) return json([]);
    if (url.pathname === "/rest/v1/rpc/current_account_mfa_recovery_status") return json({ locked: false, state: "none" });
    if (url.pathname === "/rest/v1/profiles") {
      const profile = { id: accountID, username: `moin.shift_${"a".repeat(19)}`, avatar_path: null, account_setup_version: 2 };
      return json(request.headers().accept?.includes("vnd.pgrst.object") ? profile : [profile]);
    }
    if (url.pathname === "/rest/v1/current_account_entitlements") return mode === "error" ? json({ message: "Synthetic unavailable" }, 503) : json([{ account_id: accountID, entitlement_key: "todo_plus", status: mode === "paused" ? "expired" : "active", access_mode: mode === "paused" ? "read_only" : "full", expires_at: null, web_read_only_until: mode === "paused" ? "2020-01-01T00:00:00Z" : null }]);
    if (url.pathname.startsWith("/rest/v1/")) reads.push(url.pathname);
    if (url.pathname === "/rest/v1/todos") return json([{ id: taskID, user_id: accountID, task, notes: "moin.shift() readable notes ".repeat(10), is_done: false, lifecycle_state: "active", due_at: dueAt, due_time_zone: "America/Chicago", is_recurring: true, recurrence_unit: "months", recurrence_interval: 1, recurrence_mode: "finite", recurrence_count: 3, recurrence_anchor_at: dueAt, reminder_intent: "due", created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z" }]);
    if (url.pathname === "/rest/v1/rpc/current_collaboration_access") return json({ accepted_outgoing_count: 0, outgoing_invitation_limit: null, has_unlimited_collaboration: true, can_send_invitation: true });
    if (url.pathname === "/rest/v1/notification_preferences") return json(null);
    return json([]);
  });
  return reads;
}

async function noPageOverflow(page: Page) {
  const overflow = await page.evaluate(() => {
    const width = document.documentElement.scrollWidth, viewport = innerWidth;
    const elements = width <= viewport + 1 ? [] : [...document.querySelectorAll("main *")].flatMap(element => {
      const box = element.getBoundingClientRect();
      return box.right > innerWidth + 1 ? [{ tag: element.tagName, className: element.className, right: Math.round(box.right), width: Math.round(box.width) }] : [];
    }).slice(0, 10);
    return { width, viewport, elements };
  });
  expect(overflow.width, `Overflow at ${page.url()}: ${JSON.stringify(overflow.elements)}`).toBeLessThanOrEqual(overflow.viewport + 1);
}

async function textContrast(control: Locator) {
  return control.evaluate(element => {
    const canvas = document.createElement("canvas"); canvas.width = canvas.height = 1;
    const context = canvas.getContext("2d")!;
    const luminance = (color: string) => {
      context.fillStyle = color; context.fillRect(0, 0, 1, 1);
      const channels = [...context.getImageData(0, 0, 1, 1).data].slice(0, 3).map(value => {
        const n = value / 255; return n <= .04045 ? n / 12.92 : ((n + .055) / 1.055) ** 2.4;
      });
      return channels[0] * .2126 + channels[1] * .7152 + channels[2] * .0722;
    };
    const style = getComputedStyle(element), a = luminance(style.color), b = luminance(style.backgroundColor);
    return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
  });
}

test("Classic uses the Apple action palette and typography while respecting an explicit appearance", async ({ page }) => {
  await fixture(page, "full", "2026-01-02T15:15:00Z");
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/");
  await expect(page.locator(".home-new-button")).toHaveCSS("background-color", "rgb(233, 167, 0)");
  await expect(page.locator(".home-see-all-button")).toHaveCSS("background-color", "rgb(0, 108, 231)");
  await expect(page.locator(".home-stats-button")).toHaveCSS("background-color", "rgb(98, 196, 0)");
  await expect(page.locator(".home-new-button")).toHaveCSS("font-family", /Cal Sans UI/);
  await expect(page.locator(".home-new-button")).toHaveCSS("font-weight", "600");
  await page.evaluate(() => { document.documentElement.dataset.todoAppearance = "dark"; });
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(17, 19, 22)");
  await expect(page.locator(".home-see-all-button")).toHaveCSS("background-color", "rgb(103, 169, 255)");
  await page.getByRole("link", { name: /^See all to-dos/ }).click();
  await expect(page.locator(".site-header-todos .wordmark-name")).toHaveText("toDō");
  const overdue = page.locator(".todo-row-overdue");
  const overdueLabel = overdue.getByText("Overdue", { exact: true });
  await expect(overdueLabel).toBeVisible();
  expect(await textContrast(overdue)).toBeGreaterThanOrEqual(4.5);
  expect(await textContrast(overdueLabel)).toBeGreaterThanOrEqual(4.5);
});

test("Current Sync is in Settings and reflects a finished task refresh", async ({ page }) => {
  await fixture(page);
  await page.goto("/settings");
  const sync = page.getByRole("region", { name: "Sync", exact: true });
  const health = sync.getByRole("status");
  await expect(sync.getByText("Current Sync", { exact: true })).toBeVisible();
  await expect(health.getByText("Active", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: /^to-do home$/i }).click();
  await page.getByRole("link", { name: /^See all to-dos/ }).click();
  await expect(page.getByText("1 active toDō", { exact: true })).toBeVisible();
  await expect(page.getByText("Synced", { exact: true })).toHaveCount(0);
  await page.getByRole("link", { name: /^to-do home$/i }).click();
  await page.getByRole("link", { name: "Settings", exact: true }).click();
  await expect(health.getByText("Synced", { exact: true })).toBeVisible();
  expect(await textContrast(health)).toBeGreaterThanOrEqual(4.5);
});

test("Current Sync reports an unavailable task refresh without showing Synced", async ({ page }) => {
  await fixture(page);
  await page.route("https://web-review-test.invalid/rest/v1/todos?*", (route) => route.fulfill({ status: 500, json: { message: "Synthetic task refresh failed" } }));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Home could not be loaded", exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Settings", exact: true }).click();
  const health = page.getByRole("region", { name: "Sync", exact: true }).getByRole("status");
  await expect(health.getByText("Sync unavailable", { exact: true })).toBeVisible();
  await expect(health.getByText("Synced", { exact: true })).toHaveCount(0);
});

test("Stats uses account-owned tasks and refreshes completion records from another client", async ({ page }) => {
  await fixture(page);
  const recent = new Date(Date.now() - 60_000).toISOString();
  const foreignOwner = "c1111111-1111-4111-8111-111111111111";
  const rows = [
    { id: taskID, user_id: accountID, task: "Scheduled active", lifecycle_state: "active", due_at: recent, recurrence_unit: "days", recurrence_interval: 1, recurrence_mode: "continuous" },
    { id: "own-active", user_id: accountID, task: "Unscheduled active", lifecycle_state: "active", is_recurring: true },
    { id: "own-legacy", user_id: accountID, task: "Legacy completed", lifecycle_state: "done", updated_at: recent },
    { id: "own-archive", user_id: accountID, task: "Archived", lifecycle_state: "archived", is_done: true },
    { id: "own-trash", user_id: accountID, task: "Trashed", lifecycle_state: "trashed", is_done: true },
    { id: "shared-active", user_id: foreignOwner, task: "Collaborator active", lifecycle_state: "active" },
    { id: "shared-done", user_id: foreignOwner, task: "Collaborator done", lifecycle_state: "done", completed_at: recent },
  ];
  const children = [
    { id: "active-child", todo_id: taskID, user_id: accountID, is_done: false },
    { id: "completed-child", todo_id: "own-legacy", user_id: accountID, is_done: true },
    { id: "collaborator-child", todo_id: taskID, user_id: foreignOwner, is_done: true },
  ];
  await page.route("https://web-review-test.invalid/rest/v1/nanodos?*", (route) => route.fulfill({ json: children }));
  await page.route("https://web-review-test.invalid/rest/v1/todos?*", (route) => route.fulfill({ json: rows }));
  await page.goto("/stats");
  const valueFor = (selector: string, name: string) => page.locator(selector).filter({ has: page.getByText(name, { exact: true }) }).locator("strong");
  const active = valueFor(".stats-hero-metric", "Active");
  const done = valueFor(".stats-hero-metric", "Done");
  await expect(active).toHaveText("2");
  await expect(done).toHaveText("1");
  await expect(valueFor(".stats-focus-tile", "Scheduled")).toHaveText("50%");
  await expect(valueFor(".stats-focus-tile", "Recurring")).toHaveText("1");
  await expect(valueFor(".stats-progress-row", "Completion Rate")).toHaveText("25%");
  await expect(valueFor(".stats-progress-row", "NanoDo Completion")).toHaveText("50%");
  await expect(valueFor(".stats-detail-row", "Average NanoDos")).toHaveText("1.0");
  await expect(page.locator('.stats-activity-cell[title^="1 completed on"]')).toHaveCount(1);

  Object.assign(rows[0], { lifecycle_state: "done", completed_at: recent });
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await expect(active).toHaveText("1");
  await expect(done).toHaveText("2");
  await expect(valueFor(".stats-focus-tile", "Scheduled")).toHaveText("0%");
  await expect(page.locator('.stats-activity-cell[title^="2 completed on"]')).toHaveCount(1);
});

test("Stats includes task records past the first Supabase page", async ({ page }) => {
  await fixture(page);
  const rows = Array.from({ length: 1000 }, (_, id) => ({ id: `active-${id}`, user_id: accountID, lifecycle_state: "active" }));
  await page.route("https://web-review-test.invalid/rest/v1/todos?*", (route) => {
    const offset = new URL(route.request().url()).searchParams.get("offset");
    return route.fulfill({ json: offset === "1000" ? [{ id: "done-next-page", user_id: accountID, lifecycle_state: "done" }] : rows });
  });
  await page.goto("/stats");
  const metrics = page.locator(".stats-hero-metric");
  await expect(metrics.filter({ hasText: "Active" }).locator("strong")).toHaveText("1000");
  await expect(metrics.filter({ hasText: "Done" }).locator("strong")).toHaveText("1");
});

test("Stats refreshes a relationship change even without a Realtime event", async ({ page }) => {
  await fixture(page);
  const tag = { id: "stats-tag", user_id: accountID, name: "fallback-tag" };
  let linked = false;
  await page.route("https://web-review-test.invalid/rest/v1/tags?*", (route) => route.fulfill({ json: [tag] }));
  await page.route("https://web-review-test.invalid/rest/v1/todo_tags?*", (route) => route.fulfill({ json: linked ? [{ todo_id: taskID, tag_id: tag.id }] : [] }));
  await page.clock.install();
  await page.goto("/stats");
  const topTag = page.locator(".stats-detail-row").filter({ has: page.getByText("Top Tag", { exact: true }) }).locator("strong");
  await expect(topTag).toHaveText("No tag activity");
  linked = true;
  await page.clock.fastForward(30_000);
  await expect(topTag).toHaveText("#fallback-tag · 1");
});

test("authored brand labels have a spoken reading without changing visible branding or user text", async ({ page }) => {
  await fixture(page);
  await page.goto("/");
  await expect(page).toHaveTitle("toDō Web — Keep what matters in step");
  await expect(page.getByRole("link", { name: "to-do home", exact: true })).toBeVisible();
  const capture = page.getByRole("button", { name: "New to-do", exact: true });
  await expect(capture.getByText("New toDō", { exact: true })).toBeVisible();
  await capture.focus(); await capture.press("Enter");
  const editor = page.locator(".todo-editor");
  await expect(editor.getByRole("heading", { name: "New to-do", exact: true })).toBeVisible();
  const input = editor.getByRole("textbox", { name: "to-do", exact: true });
  await expect(input).toBeFocused();
  await expect(editor.locator('.todo-editor-label[aria-hidden="true"]')).toBeVisible();
  await expect(editor.locator('.todo-editor-label[aria-hidden="true"]')).toHaveText("toDō");
  await input.fill("moin.shift() toDō draft remains unchanged");
  await expect(input).toHaveValue("moin.shift() toDō draft remains unchanged");
  await editor.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(capture).toBeFocused();
  await page.goto("/todos");
  await page.getByRole("button", { name: "Search to-dos", exact: true }).click();
  const search = page.getByRole("searchbox", { name: "Search to-dos, notes, tags, and NanoDos", exact: true });
  await expect(search).toBeVisible();
  await expect(search).toHaveAttribute("placeholder", "Search toDōs, notes, tags, NanoDos");
});

test("an empty to-do list uses the Apple prompt and a single inline Add action", async ({ page }) => {
  await fixture(page);
  await page.route("https://web-review-test.invalid/rest/v1/todos?*", (route) => route.fulfill({ json: [] }));
  await page.goto("/todos");
  const empty = page.locator(".empty-state");
  await expect(empty.getByRole("heading", { name: "What’s worth doing today?", exact: true })).toBeVisible();
  await expect(empty.getByText("Start with your first toDō.", { exact: true })).toBeVisible();
  await expect(empty).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(empty.locator("svg")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Add a new to-do", exact: true })).toHaveCount(0);
  await expect(empty.getByRole("button")).toHaveCount(1);
  const add = empty.getByRole("button", { name: "Add to-do", exact: true });
  await expect(add).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await add.press("Enter");
  await expect(page.getByRole("textbox", { name: "to-do", exact: true })).toBeFocused();
  await expect(empty).toHaveCount(0);
  await page.getByRole("button", { name: "Close to-do editor", exact: true }).click();
  await expect(add).toBeFocused();
});

test("the complete to-do search panel expands and collapses, restores focus, and clears a hidden query", async ({ page }) => {
  await fixture(page);
  await page.goto("/todos");
  const openSearch = page.getByRole("button", { name: "Search to-dos", exact: true });
  const hideSearch = page.getByRole("button", { name: "Hide search", exact: true });
  const panel = page.locator("#workspace-search");
  const tools = panel.getByRole("search");
  const field = page.getByRole("searchbox");
  const group = tools.getByRole("combobox", { name: "Group", exact: true });
  await expect(openSearch).toHaveAttribute("aria-expanded", "false");
  await expect(tools).toHaveCount(0);
  await expect(page.getByRole("combobox")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Reset list view", exact: true })).toHaveCount(0);
  await expect(field).toHaveCount(0);
  expect(await panel.evaluate((element) => element.getBoundingClientRect().height)).toBe(0);
  await panel.evaluate((element) => {
    element.dataset.expansionTransitions = "0";
    element.addEventListener("transitionend", (event) => {
      if (event instanceof TransitionEvent && event.propertyName === "grid-template-rows") {
        element.dataset.expansionTransitions = String(Number(element.dataset.expansionTransitions) + 1);
      }
    });
  });

  await openSearch.press("Enter");
  await expect(hideSearch).toHaveAttribute("aria-expanded", "true");
  await expect(field).toBeFocused();
  await expect(panel).toHaveAttribute("data-expansion-transitions", "1");
  await expect(tools.getByRole("combobox", { name: "Filter", exact: true })).toBeVisible();
  await expect(tools.getByRole("combobox", { name: "Order", exact: true })).toBeVisible();
  await expect(group).toBeVisible();
  await expect(tools.getByRole("button", { name: "Reset list view", exact: true })).toBeVisible();
  await group.selectOption("due");
  await field.fill("no matching synthetic item");
  await expect(page.getByRole("heading", { name: "No to-dos match this view.", exact: true })).toBeVisible();
  const noResults = page.locator(".empty-state");
  await expect(noResults.getByRole("button")).toHaveCount(1);
  await noResults.getByRole("button", { name: "Clear view", exact: true }).click();
  await expect(field).toBeFocused();
  await expect(page.getByText(task, { exact: true })).toBeVisible();
  await field.fill("no matching synthetic item");
  await field.press("Escape");
  await expect(openSearch).toBeFocused();
  await expect(field).toHaveCount(0);
  await expect(tools).toHaveCount(0);
  await expect(panel).toHaveAttribute("data-expansion-transitions", "2");
  expect(await panel.evaluate((element) => element.getBoundingClientRect().height)).toBe(0);
  await expect(page.getByText(task, { exact: true })).toBeVisible();

  await openSearch.click();
  await expect(field).toHaveValue("");
  await expect(group).toHaveValue("due");
  await tools.getByRole("button", { name: "Reset list view", exact: true }).click();
  await expect(group).toHaveValue("none");
  await hideSearch.click();
  await expect(openSearch).toBeFocused();
  await expect(field).toHaveCount(0);
});

test("to-do search stays within the narrow layout with reduced motion", async ({ page }) => {
  await fixture(page);
  await page.setViewportSize({ width: 320, height: 740 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/todos");
  await page.getByRole("button", { name: "Search to-dos", exact: true }).click();
  await expect(page.getByRole("searchbox")).toBeFocused();
  await noPageOverflow(page);
  await page.getByRole("button", { name: "Hide search", exact: true }).click();
  await expect(page.getByRole("searchbox")).toHaveCount(0);
  await expect.poll(() => page.locator("#workspace-search").evaluate(element => element.getBoundingClientRect().height)).toBe(0);
});

test("Home links open Settings, Stats, and all to-dos and preserve browser history", async ({ page }) => {
  await fixture(page);
  await page.goto("/");
  const home = page.getByRole("heading", { name: "What matters now?", exact: true });
  const documentStart = await page.evaluate(() => performance.timeOrigin);
  for (const [label, path, headingID] of [
    ["Settings", "/settings", "#settings-title"],
    ["Stats", "/stats", "#stats-title"],
    [/^See all to-dos/, "/todos", "#workspace-title"],
  ] as const) {
    await expect(home).toBeVisible();
    await page.getByRole("link", { name: label }).click();
    await expect(page).toHaveURL(new URL(path, page.url()).href, { timeout: 5_000 });
    await expect(page.locator(headingID)).toBeAttached();
    expect(await page.evaluate(() => performance.timeOrigin)).toBe(documentStart);
    await page.goBack();
  }
  await expect(home).toBeVisible();
  await page.goForward();
  await expect(page.locator("#workspace-title")).toBeAttached();
});

for (const width of [320, 768, 1280]) {
  test(`responsive routes at ${width}px with long content`, async ({ page }) => {
    test.setTimeout(90_000);
    await fixture(page);
    await page.setViewportSize({ width, height: 900 });
    for (const path of ["/", "/todos", `/todos/${taskID}`, "/account", "/account/profile", "/account/collabs", "/stats", "/settings", "/settings/appearance", "/settings/behavior", "/settings/notifications", "/settings/tags", "/settings/data", "/settings/archives", "/settings/trash", "/settings/sync", "/settings/membership", "/settings/about", "/settings/releases"]) {
      await page.goto(path);
      await expect(page.locator("main h1").first()).toBeAttached();
      await expect(page.locator(".loading-card")).toHaveCount(0);
      await expect(page.locator("main .sign-in-card")).toHaveCount(0);
      await noPageOverflow(page);
      if (path === "/account/profile") {
        for (const element of await page.locator(".profile-summary h2, .profile-row strong").all()) {
          const box = await element.boundingBox();
          expect(box).not.toBeNull(); expect(box!.x).toBeGreaterThanOrEqual(0);
          expect(box!.x + box!.width).toBeLessThanOrEqual(width + 1);
        }
      }
    }
    await page.goto(`/todos/${taskID}`);
    await page.getByRole("button", { name: "Edit to-do", exact: true }).click();
    await noPageOverflow(page);
    await expect(page.getByRole("button", { name: "Update to-do", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Close to-do editor", exact: true }).click();
    await page.getByRole("link", { name: "Back to active to-dos", exact: true }).click();
    await expect(page).toHaveURL(/\/todos$/);
    await page.goBack();
    await expect(page.getByRole("heading", { name: task, exact: true })).toBeVisible();
  });
}

test("sign-in focus remains visible, unclipped and usable with reduced motion and large text", async ({ page }) => {
  await fixture(page, "signedOut");
  await page.setViewportSize({ width: 320, height: 740 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const username = page.getByLabel("Username", { exact: true });
  await expect(username).toBeVisible();
  await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; });
  await username.focus();
  await username.fill("web_review");
  const focus = await username.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    const inset = Number.parseFloat(style.outlineWidth) + Number.parseFloat(style.outlineOffset);
    let parent = element.parentElement;
    while (parent) {
      const css = getComputedStyle(parent);
      if ([css.overflow, css.overflowX, css.overflowY].some((value) => ["hidden", "clip"].includes(value))) {
        const bounds = parent.getBoundingClientRect();
        if (rect.left - inset < bounds.left || rect.right + inset > bounds.right || rect.top - inset < bounds.top || rect.bottom + inset > bounds.bottom) return { visible: false };
      }
      parent = parent.parentElement;
    }
    return { visible: style.outlineStyle !== "none" || style.boxShadow !== "none" };
  });
  expect(focus.visible).toBe(true);
  await noPageOverflow(page);
  await username.press("Enter");
  await expect(page.getByRole("button", { name: "Use passkey", exact: true })).toBeFocused();
  await page.getByRole("button", { name: "Use password", exact: true }).click();
  await expect(page.getByLabel("Password", { exact: true })).toBeFocused();
  await expect(page.getByLabel("Email", { exact: true })).toHaveCount(0);
  await noPageOverflow(page);
});

test("task editors focus the first field and restore their keyboard opener on cancel", async ({ page }) => {
  await fixture(page);
  for (const [path, name] of [["/", "New to-do"], [`/todos/${taskID}`, "Edit to-do"]]) {
    await page.goto(path);
    const opener = page.getByRole("button", { name, exact: true });
    await opener.focus(); await opener.press("Enter");
    await expect(page.getByRole("textbox", { name: "to-do", exact: true })).toBeFocused();
    expect(await page.locator("[aria-labelledby]").evaluateAll(elements => elements.flatMap(element =>
      (element.getAttribute("aria-labelledby") ?? "").split(/\s+/).filter(id => id && !document.getElementById(id))))).toEqual([]);
    await page.getByRole("button", { name: "Close to-do editor", exact: true }).click();
    await expect(opener).toBeFocused();
  }
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`passkey action retains readable contrast across themes in ${colorScheme} appearance`, async ({ page }) => {
    await fixture(page, "signedOut");
    await page.emulateMedia({ colorScheme });
    await page.goto("/");
    await page.getByLabel("Username", { exact: true }).fill("web_review");
    await page.getByRole("button", { name: "Move forward to sign-in options", exact: true }).click();
    const button = page.getByRole("button", { name: "Use passkey", exact: true });
    for (const theme of ["default", "coastal", "ember", "orchard", "midnight", "shift"]) {
      await page.evaluate(({ theme, colorScheme }) => {
        document.documentElement.dataset.todoTheme = theme;
        document.documentElement.dataset.todoAppearance = colorScheme;
      }, { theme, colorScheme });
      for (const hover of [false, true]) {
        if (hover) await button.hover(); else await page.mouse.move(0, 0);
        // Transitions are presentation-only; sample their settled colors.
        await page.evaluate(() => document.getAnimations().forEach(animation => animation.finish()));
        const contrast = await textContrast(button);
        expect(contrast, `${theme}/${colorScheme}/${hover ? "hover" : "rest"}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  test(`task actions and toolbar icons remain legible across themes in ${colorScheme} appearance`, async ({ page }) => {
    await fixture(page);
    await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
    for (const [path, selectors] of [
      ["/", [".home-new-button", ".home-see-all-button", ".home-stats-button", ".header-settings-link"]],
      ["/todos", [".workspace-new-button", ".toggle-search-button", ".header-home-link"]],
      [`/todos/${taskID}`, [".detail-action-row .primary-button"]],
    ] as const) {
      await page.goto(path);
      await expect(page.locator(selectors[0])).toBeVisible();
      for (const theme of ["default", "coastal", "ember", "orchard", "midnight", "shift"]) {
        await page.evaluate(({ theme, colorScheme }) => {
          document.documentElement.dataset.todoTheme = theme;
          document.documentElement.dataset.todoAppearance = colorScheme;
        }, { theme, colorScheme });
        for (const selector of selectors) {
          const control = page.locator(selector); await expect(control).toBeVisible();
          for (const hover of [false, true]) {
            if (hover) await control.hover(); else await page.mouse.move(0, 0);
            await page.evaluate(() => document.getAnimations().forEach(animation => animation.finish()));
            expect(await textContrast(control), `${path}/${theme}/${colorScheme}/${selector}/${hover}`).toBeGreaterThanOrEqual(4.5);
          }
        }
      }
    }
  });
}

for (const mode of ["paused", "error"] as const) {
  test(`${mode} presentation fails closed without mounting data routes`, async ({ page }) => {
    const reads = await fixture(page, mode);
    await page.goto("/settings/data");
    await expect(page.getByRole("heading", { name: mode === "paused" ? "Web access paused" : "Web access unavailable", exact: true })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole("button", { name: "Log out", exact: true })).toBeVisible();
    expect(reads).toEqual([]);
  });
}

test.describe("Chicago clock-change input", () => {
  test.use({ timezoneId: "America/Chicago" });
  test("rejects a nonexistent DST time instead of shifting and saving it", async ({ page }) => {
    await fixture(page);
    await page.goto("/todos");
    await page.getByRole("button", { name: "Add a new to-do", exact: true }).click();
    await page.getByRole("textbox", { name: "to-do", exact: true }).fill("DST fixture");
    await page.getByLabel("Due", { exact: true }).fill("2030-03-10T02:30");
    await expect(page.getByRole("button", { name: "Save to-do", exact: true })).toBeDisabled();
    await expect(page.getByText("Choose a valid local time; this time may not exist because the clocks change.", { exact: true })).toBeVisible();
    await page.getByLabel("Due", { exact: true }).fill("2030-03-10T03:30");
    await expect(page.getByRole("button", { name: "Save to-do", exact: true })).toBeEnabled();
    await expect(page.getByLabel("Due", { exact: true })).toHaveValue("2030-03-10T03:30");
  });
});

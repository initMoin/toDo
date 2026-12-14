import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { runInNewContext } from "node:vm";

const supabaseDirectory = existsSync(new URL("../../supabase/", import.meta.url))
  ? "../../supabase"
  : "../../Shared/Supabase";

function readSupabaseFile(relativePath) {
  return readFile(new URL(`${supabaseDirectory}/${relativePath}`, import.meta.url), "utf8");
}

async function render(pathname = "/") {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}`);
  const { default: worker } = await import(workerUrl.href);

  return worker.fetch(
    new Request(`http://localhost${pathname}`, { headers: { accept: "text/html" } }),
    {
      ASSETS: { fetch: async () => new Response("Not found", { status: 404 }) },
    },
    { waitUntil() {}, passThroughOnException() {} },
  );
}

test("server-renders the Home orientation surface without demo tasks", async () => {
  const response = await render();
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);

  const html = await response.text();
  assert.match(html, /<title>toDō Web — Keep what matters in step<\/title>/i);
  assert.match(html, /What matters now\?|Connect Supabase to open Home|class="loading-card"/);
  assert.match(html, /See all toDōs|Connect Supabase to open Home|class="loading-card"/);
  assert.doesNotMatch(html, /Home stays paused until this provider is resolved to a username\.|Loading your Home…/);
  assert.match(html, /class="wordmark"/);
  assert.doesNotMatch(html, /What needs doing\?|codex-preview|react-loading-skeleton/i);
});

test("renders ToDosView at the /todos route", async () => {
  const response = await render("/todos");
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /Connect Supabase to test the Web app|class="loading-card"/);
  assert.doesNotMatch(html, /Sync and account data stay paused until this provider is resolved to a username\.|Loading your toDōs…/);
  assert.match(html, /class="wordmark" aria-hidden="true"><span class="wordmark-name" dir="ltr">toD<span class="wordmark-o">ō<\/span><\/span><\/span><span class="sr-only">to-do<\/span>/);
});

test("renders the Web-native Account, Stats, Settings, and nested detail routes", async () => {
  const [accountResponse, settingsAccountResponse, statsResponse, settingsResponse, profileResponse, aboutResponse, releasesResponse] = await Promise.all([
    render("/account"),
    render("/account?from=settings"),
    render("/stats"),
    render("/settings"),
    render("/account/profile"),
    render("/settings/about"),
    render("/settings/releases"),
  ]);
  assert.equal(accountResponse.status, 200);
  assert.equal(settingsAccountResponse.status, 200);
  assert.equal(statsResponse.status, 200);
  assert.equal(settingsResponse.status, 200);
  assert.equal(profileResponse.status, 200);
  assert.equal(aboutResponse.status, 200);
  assert.equal(releasesResponse.status, 200);
  assert.match(await accountResponse.text(), /Account|class="loading-card"/);
  const settingsAccountHTML = await settingsAccountResponse.text();
  assert.match(settingsAccountHTML, /site-header-account-settings/);
  assert.match(settingsAccountHTML, /href="\/settings"/);
  assert.match(await statsResponse.text(), /Measure what matters|Stats|class="loading-card"/);
  assert.match(await settingsResponse.text(), /Settings|class="loading-card"/);
  assert.match(await profileResponse.text(), /My Profile|class="loading-card"/);
  assert.match(await aboutResponse.text(), /about toDō|class="loading-card"/);
  assert.match(await releasesResponse.text(), /release history|class="loading-card"/);
});

test("renders the Collabs membership route", async () => {
  const response = await render("/account/collabs");
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /Collabs|Connect Supabase to open Collabs|class="loading-card"/);
  assert.match(html, /site-header-account-detail/);
  assert.match(html, /href="\/account"/);
  const source = await readFile(new URL("../features/account/CollabsView.tsx", import.meta.url), "utf8");
  assert.match(source, /sendCollabInvitation/);
  assert.match(source, /acceptCollabInvitation/);
  assert.match(source, /removeCollabUser/);
  assert.match(source, /copyInvitationLink/);
  assert.match(source, /deleteCollab/);
  assert.match(source, /updateCollab/);
  assert.match(source, /webAccessState !== "granted"/);
  assert.match(source, /Read-only Web access/);
});

test("renders the browser-native detail route boundary", async () => {
  const response = await render("/todos/example-todo");
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /Connect Supabase to open this toDō|class="loading-card"/);
  assert.doesNotMatch(html, /Sync and account data stay paused until this provider is resolved to a username\.|Loading your toDō…/);
  assert.match(html, /Back to active toDōs|toDōs/);
});

test("renders every Settings submenu route with a Settings back boundary", async () => {
  const submenuPaths = [
    "/settings/membership",
    "/settings/sync",
    "/settings/appearance",
    "/settings/tags",
    "/settings/behavior",
    "/settings/notifications",
    "/settings/tour",
    "/settings/data",
    "/settings/archives",
    "/settings/trash",
  ];
  const responses = await Promise.all(submenuPaths.map((path) => render(path)));

  for (const response of responses) {
    assert.equal(response.status, 200);
    const html = await response.text();
    assert.match(html, /site-header-settings-detail/);
    assert.match(html, /href="\/settings"/);
  }
});

test("renders the native app handoff boundary", async () => {
  const response = await render("/handoff");
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /Open toDō on your device|App handoff/);
});

test("keeps Web integration table grants explicit", async () => {
  const migration = await readSupabaseFile("migrations/20260910120000_harden_web_integration_grants.sql");
  assert.match(migration, /grant select, insert, update, delete on table public\.web_push_subscriptions to authenticated/);
  assert.match(migration, /grant all on table public\.web_push_events to service_role/);
  assert.match(migration, /grant select on table public\.web_calendar_feeds to authenticated/);
});

test("keeps the Web 3.1 feature ledger aligned with the release gates", async () => {
  const matrix = await readFile(new URL("../docs/WebFeatureMatrix.md", import.meta.url), "utf8");
  assert.match(matrix, /Collab membership slice \| Implemented/);
  assert.match(matrix, /Native-app → Web authentication handoff \| Implemented locally/);
  assert.match(matrix, /separate authorization\s+for commit\/push and Cloudflare deployment/);
  assert.match(matrix, /After approved compatible backend and Web deployments/);
  assert.match(matrix, /Obtain final public-release approval/);
  assert.match(matrix, /No browser secret, service-role key, VAPID private key/);
});

test("provides a read-only production smoke command", async () => {
  const packageJSON = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
  const verifier = await readFile(new URL("../scripts/verify-production.mjs", import.meta.url), "utf8");
  assert.equal(packageJSON.scripts["verify:production"], "node scripts/verify-production.mjs");
  assert.match(verifier, /\/handoff/);
  assert.match(verifier, /self\.skipWaiting\(\)/);
  assert.match(verifier, /assetlinks\.json/);
  assert.match(verifier, /apple-app-site-association/);
  assert.doesNotMatch(verifier, /SUPABASE_SERVICE_ROLE|VAPID_PRIVATE|TODO_WEB_PUSH_WEBHOOK_SECRET/i);
});

test("production verifier bounds GETs and reports failures without instructing an unapproved deployment", () => {
  for (const outdated of [false, true]) {
    const stub = `globalThis.fetch = async (url, options) => {
      if (options.redirect !== "manual" || !options.signal || (options.method && options.method !== "GET")) throw new Error("Expected bounded read-only check");
      const path = new URL(url).pathname;
      const body = path.endsWith("assetlinks.json") ? "[]" : path.endsWith("apple-app-site-association") ? "{}" : path === "/sw.js" ? "self.skipWaiting() self.clients.claim() function safeDestination(value) url.origin !== self.location.origin" : "fixture";
      return new Response(body, { status: ${outdated} && path === "/handoff" ? 404 : 200, headers: { "content-type": "application/json" } });
    };`;
    const result = spawnSync(process.execPath, ["--import", `data:text/javascript,${encodeURIComponent(stub)}`, fileURLToPath(new URL("../scripts/verify-production.mjs", import.meta.url))], {
      encoding: "utf8", timeout: 10_000, env: { TODO_WEB_ORIGIN: "https://synthetic-test.invalid" },
    });
    assert.equal(result.status, outdated ? 1 : 0);
    assert.equal((result.stdout.match(/^(PASS|FAIL) /gm) ?? []).length, 5);
    if (outdated) {
      assert.match(result.stdout, /FAIL.*handoff route/);
      assert.match(result.stderr, /separately approved rollout/);
      assert.doesNotMatch(result.stderr, /Deploy the reconciled Web payload/);
    }
  }
});

test("keeps Web Push notification deep links same-origin and immediately controlled", async () => {
  const serviceWorker = await readFile(new URL("../public/sw.js", import.meta.url), "utf8");
  assert.match(serviceWorker, /self\.skipWaiting\(\)/);
  assert.match(serviceWorker, /self\.clients\.claim\(\)/);
  assert.match(serviceWorker, /function safeDestination\(value\)/);
  assert.match(serviceWorker, /url\.origin !== self\.location\.origin/);
  assert.match(serviceWorker, /parsed && typeof parsed === "object"/);
  const origin = "https://do.yourtodo.today";
  const safeDestination = runInNewContext(`${serviceWorker}\nsafeDestination`, {
    URL,
    self: { location: { origin }, addEventListener() {} },
  });
  assert.equal(safeDestination(`${origin}/todos?filter=active`), "/todos?filter=active");
  assert.equal(safeDestination(`${origin}//todos`), "/");
});

test("keeps the documented Web and Supabase boundaries present", async () => {
  const [auth, signIn, data, decisions, migrations, webMigration, webIntegrations, webPush, calendarFeed, layout, routeTransition, home, todos, detail, workspace, settings, submenu, stats, account, providerMethods, security, about, releaseHistory, releaseData, legalShell, appFrame, link, avatar, icon, styles, changelog, readiness, preferences, refresh, editor] = await Promise.all([
    readFile(new URL("../features/auth/AuthProvider.tsx", import.meta.url), "utf8"),
    readFile(new URL("../features/auth/SignInCard.tsx", import.meta.url), "utf8"),
    readFile(new URL("../features/todos/data.ts", import.meta.url), "utf8"),
    readFile(new URL("../docs/WebFoundationDecisions.md", import.meta.url), "utf8"),
    readSupabaseFile("migrations/20260716190000_add_collab_todos.sql"),
    readSupabaseFile("migrations/20260814150000_add_web_push_and_calendar_integration.sql"),
    readFile(new URL("../lib/webIntegrations.ts", import.meta.url), "utf8"),
    readSupabaseFile("functions/todo-web-push/index.ts"),
    readSupabaseFile("functions/todo-calendar-feed/index.ts"),
    readFile(new URL("../app/layout.tsx", import.meta.url), "utf8"),
    readFile(new URL("../components/RouteTransition.tsx", import.meta.url), "utf8"),
    readFile(new URL("../features/home/Home.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/todos/page.tsx", import.meta.url), "utf8"),
    readFile(new URL("../features/todos/ToDoDetail.tsx", import.meta.url), "utf8"),
    readFile(new URL("../features/todos/ToDoWorkspace.tsx", import.meta.url), "utf8"),
    readFile(new URL("../features/settings/Settings.tsx", import.meta.url), "utf8"),
    readFile(new URL("../features/settings/SettingsSubmenuView.tsx", import.meta.url), "utf8"),
    readFile(new URL("../features/stats/Stats.tsx", import.meta.url), "utf8"),
    readFile(new URL("../features/account/AccountView.tsx", import.meta.url), "utf8"),
    readFile(new URL("../features/auth/ProviderMethodsCard.tsx", import.meta.url), "utf8"),
    readFile(new URL("../features/auth/AccountSecurityCard.tsx", import.meta.url), "utf8"),
    readFile(new URL("../features/settings/AboutView.tsx", import.meta.url), "utf8"),
    readFile(new URL("../features/settings/ReleaseHistoryView.tsx", import.meta.url), "utf8"),
    readFile(new URL("../lib/webReleaseData.ts", import.meta.url), "utf8"),
    readFile(new URL("../app/legal/LegalShell.tsx", import.meta.url), "utf8"),
    readFile(new URL("../components/AppFrame.tsx", import.meta.url), "utf8"),
    readFile(new URL("../components/Link.tsx", import.meta.url), "utf8"),
    readFile(new URL("../features/account/ProfileAvatar.tsx", import.meta.url), "utf8"),
    readFile(new URL("../components/Icon.tsx", import.meta.url), "utf8"),
    readFile(new URL("../app/globals.css", import.meta.url), "utf8"),
    readFile(new URL("../CHANGELOG.md", import.meta.url), "utf8"),
    readFile(new URL("../docs/WebReleaseReadiness.md", import.meta.url), "utf8"),
    readFile(new URL("../lib/webPreferences.ts", import.meta.url), "utf8"),
    readFile(new URL("../lib/webRefresh.ts", import.meta.url), "utf8"),
    readFile(new URL("../features/todos/TodoEditor.tsx", import.meta.url), "utf8"),
  ]);

  assert.match(auth, /signInWithOAuth/);
  assert.match(auth, /signInWithPasskey/);
  assert.match(auth, /verifyEmailCode/);
  assert.match(auth, /mfa\.challengeAndVerify/);
  assert.match(auth, /getAuthenticatorAssuranceLevel/);
  assert.match(auth, /pendingAuthenticationStorageKey/);
  assert.match(auth, /sessionStorage/);
  assert.match(auth, /resolutionRequestID/);
  assert.match(signIn, /apple/);
  assert.match(signIn, /google/);
  assert.match(signIn, /Use passkey/);
  assert.match(signIn, /Use password/);
  assert.match(signIn, /password-totp-code/);
  assert.match(data, /current_account_entitlements/);
  assert.match(data, /from\("todos"\)/);
  assert.match(data, /from\("nanodos"\)/);
  assert.match(data, /from\("todo_tags"\)/);
  assert.doesNotMatch(auth + signIn + data, /service_role|SUPABASE_SERVICE_ROLE/i);
  assert.match(data, /updateTodoCompletion/);
  assert.match(data, /createTodo/);
  assert.match(data, /loadCollabs/);
  assert.match(data, /createCollab/);
  assert.match(data, /current_collaboration_access/);
  assert.match(data, /send_collab_invitation/);
  assert.match(data, /lifecycle_state: "active"/);
  assert.match(home, /NewTodoComposer/);
  assert.doesNotMatch(home, /disabled\s+aria-describedby="capture-note"/);
  assert.match(data, /lifecycle_state: isDone \? "done" : "active"/);
  assert.match(home, /What matters now\?/);
  assert.match(home, /home-completed-summary/);
  assert.match(home, /name="bar-chart"/);
  assert.doesNotMatch(home, /Open all toDōs/);
  assert.doesNotMatch(home, /Capture it first; add details when you need them\./);
  assert.match(home, /href="\/todos"/);
  assert.match(todos, /ToDoWorkspace/);
  assert.match(todos, /initialFilter/);
  assert.match(detail, /!isResolved/);
  assert.match(detail, /Complete toDō/);
  assert.match(detail, /Continue to Settings/);
  assert.doesNotMatch(detail, /No extra detail yet\.|No NanoDos yet\./);
  assert.match(workspace, /todo-complete-button/);
  assert.match(workspace, /todo-utility-tray/);
  assert.match(workspace, /isTodoDueSoon/);
  assert.match(workspace, /subscribeToWebRefresh/);
  assert.match(workspace, /preferences\.removeAction/);
  assert.match(detail, /readStoredWebPreferences/);
  assert.match(editor, /tagsByDefault/);
  assert.doesNotMatch(editor, /Keep a recurring toDō on your list\.|Break this toDō into smaller steps\.|No NanoDos yet\./);
  const handoff = await readFile(new URL("../features/auth/AppHandoffView.tsx", import.meta.url), "utf8");
  const handoffClient = await readFile(new URL("../lib/appHandoff.ts", import.meta.url), "utf8");
  const handoffDocs = await readFile(new URL("../docs/WebAppHandoff.md", import.meta.url), "utf8");
  assert.match(handoff, /exchangeAppHandoff/);
  assert.match(handoff, /HANDOFF_TIMEOUT_MS/);
  assert.match(handoffClient, /todo-auth-handoff/);
  assert.match(handoffClient, /safeHandoffReturnTo/);
  assert.match(handoffClient, /url\.origin !== origin \|\| url\.pathname\.startsWith\("\/\/"\)/);
  assert.match(handoffClient, /verifyOtp/);
  assert.doesNotMatch(handoffClient, /service_role|SUPABASE_SERVICE_ROLE/i);
  assert.match(handoffDocs, /one-time exchange\s+code/);
  assert.match(data, /TodoSaveError/);
  assert.match(editor, /Reload this view/);
  assert.match(data, /from\("tags"\)/);
  assert.match(data, /function resolveTags/);
  assert.match(await readFile(new URL("../features/auth/AccountSetupCard.tsx", import.meta.url), "utf8"), /Sign out and try again/);
  assert.doesNotMatch(workspace, /The Web client only reads records/);
  assert.doesNotMatch(settings, /ProviderMethodsCard|signOut/);
  assert.match(settings, /href="\/account\?from=settings"/);
  assert.doesNotMatch(settings, /coming later|not available yet/);
  assert.match(submenu, /Notification\.requestPermission/);
  assert.match(submenu, /updateTodoLifecycle/);
  assert.match(submenu, /createTag/);
  assert.match(submenu, /todoTheme|data-todo-theme/);
  assert.match(submenu, /Supabase account/);
  assert.match(settings, /href="\/settings\/sync"/);
  assert.doesNotMatch(submenu, /coming later|not available yet|not enabled in this slice/);
  assert.match(account, /ProviderMethodsCard/);
  assert.doesNotMatch(providerMethods, /connectProvider/);
  assert.doesNotMatch(providerMethods, /Connect \$\{label\}/);
  assert.doesNotMatch(security, /registerPasskey|setPassword|enrollTOTP|unenrollMFA/);
  assert.match(security, /aria-readonly/);
  assert.match(auth, /listFactors/);
  assert.doesNotMatch(auth, /\.mfa\.(?:enroll|unenroll)|\.auth\.(?:updateUser|reauthenticate|registerPasskey|linkIdentity)/);
  assert.doesNotMatch(security, /account-security-totp-qr|account-security-secret|enrollTOTP|unenrollMFA|setPassword|registerPasskey/);
  assert.match(security, /Authenticator app/);
  assert.match(security, /Managed in native apps/);
  assert.doesNotMatch(security, /emailVerified \? "Configured"/);
  assert.match(submenu, /requireAAL2/);
  assert.match(submenu, /webAccessState !== "granted"/);
  assert.match(account, /signOut/);
  assert.match(account, /Collabs/);
  assert.doesNotMatch(account, /invitation/i);
  assert.doesNotMatch(account, /Where to Save/);
  assert.match(account, /Account Actions/);
  assert.doesNotMatch(account, /support/i);
  assert.match(appFrame, /href="\/account"/);
  assert.match(appFrame, /\["granted", "readOnly"\]\.includes\(webAccessState\)/);
  assert.match(appFrame, /site-header-restricted/);
  assert.match(appFrame, /restricted-access-card/);
  assert.match(appFrame, /restricted-logout-button/);
  assert.match(appFrame, /toDō\+ required/);
  assert.match(appFrame, /Log out/);
  assert.doesNotMatch(appFrame, /<button[^>]*>\s*Log out\s*<\/button>/);
  assert.doesNotMatch(appFrame, /legal\/(privacy|terms)/);
  assert.match(link, /prefetch=\{false\}/);
  assert.match(avatar, /profile-avatar/);
  assert.match(avatar, /avatarURL/);
  assert.doesNotMatch(avatar, /profile-avatar-initials|getInitials/);
  assert.doesNotMatch(home, /Text first|Use New toDō|You can add reminder intent|No due date/);
  assert.match(styles, /brand\/brand-plus-reference\.jpg/);
  assert.match(styles, /background-clip: text/);
  assert.match(styles, /sign-in-provider-reveal/);
  assert.match(styles, /overflow: hidden/);
  assert.match(styles, /flex: 0 0 var\(--profile-avatar-size\)/);
  assert.match(icon, /gear/);
  assert.match(stats, /Measure what matters/);
  assert.match(stats, /Completion rhythm/);
  assert.doesNotMatch(stats, /<p className="eyebrow">Stats<\/p>/);
  assert.doesNotMatch(workspace, /className="workspace-context"/);
  assert.match(about, /shift beneath the view/);
  assert.match(about, /All Release History/);
  assert.match(about, /brand\/shift-logomark\.png/);
  assert.match(about, /about-brand-link/);
  assert.match(about, /arrow-up-right/);
  assert.match(about, /target="_blank"/);
  assert.doesNotMatch(about, /about-brand-card/);
  assert.doesNotMatch(about, /custom reminder sounds|voice entry|Apple Watch|Unified the experience across/);
  assert.doesNotMatch(about, /about-link-list|about-section/);
  assert.match(releaseHistory, /webReleases/);
  assert.match(releaseData, /version: "3\.1 Web"/);
  assert.doesNotMatch(releaseHistory, /Apple Watch|Live Activities|voice entry|custom reminder sounds/);
  assert.match(changelog, /Deliberate 3\.1 boundaries/);
  assert.match(changelog, /intentionally scoped/);
  assert.match(changelog, /protected invitation links/);
  assert.match(readiness, /Explicit 3\.1 Collab contract/);
  assert.match(readiness, /Production integrations/);
  assert.doesNotMatch(legalShell, /Back to app/);
  assert.match(legalShell, /Last updated October 12, 2026/);
  assert.match(decisions, /Familiar to a toDō user\. Native to the platform\./);
  assert.match(decisions, /Web Push and calendar integration migration/);
  assert.match(migrations, /create policy "todos_select_accessible"/);
  assert.match(webMigration, /web_push_subscriptions/);
  assert.match(webMigration, /web_calendar_feeds/);
  assert.match(webMigration, /enqueue_due_web_push_events/);
  assert.match(webIntegrations, /registerWebPushSubscription/);
  assert.match(webIntegrations, /unregisterWebPushSubscription/);
  assert.match(webIntegrations, /hasRegisteredWebPushSubscription/);
  assert.match(webIntegrations, /\.eq\("user_id", userID\)/);
  assert.match(webIntegrations, /\.eq\("endpoint", subscription\.endpoint\)/);
  assert.match(webIntegrations, /getRegistration\("\/"\)/);
  assert.match(webIntegrations, /createCalendarFeedURL/);
  assert.match(webIntegrations, /copyTextToClipboard/);
  assert.match(webIntegrations, /CLIPBOARD_TIMEOUT_MS/);
  assert.match(webIntegrations, /INTEGRATION_TIMEOUT_MS/);
  assert.match(submenu, /disabled=\{isCalendarBusy\}/);
  assert.match(submenu, /Copying Calendar Feed URL/);
  assert.match(submenu, /Calendar Feed URL Copy Failed/);
  assert.match(submenu, /Regenerate Feed URL/);
  assert.match(webPush, /TODO_WEB_PUSH_WEBHOOK_SECRET/);
  assert.match(webPush, /todo_due/);
  assert.match(calendarFeed, /text\/calendar/);
  assert.match(calendarFeed, /recurrence_unit/);
  assert.match(calendarFeed, /RRULE:/);
  assert.match(calendarFeed, /FREQ=/);
  assert.match(migrations, /create policy "nanodos_select_accessible"/);
  assert.match(layout, /do\.yourtodo\.today/);
  assert.match(layout, /RouteTransition/);
  assert.match(routeTransition, /routeDepth/);
  assert.match(routeTransition, /popstate/);
  assert.match(routeTransition, /account\/collabs/);
  assert.match(preferences, /todo-web-preferences-changed/);
  assert.match(preferences, /normalizeWebPreferences/);
  assert.match(refresh, /pageshow/);
});

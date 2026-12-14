# toDō Web changelog

This changelog describes the Web product only. Native-platform release notes
belong to their respective Apple, Android, and other client histories.

## Unreleased — October 27, 2026

- Fixed malformed-image and JPEG-preparation failures, duplicate Save during
  encoding and stale encodes after image replacement/navigation. Errors restore
  the chooser; no failed preparation starts an upload.
- Removed the redundant unlabelled native file control from keyboard/VoiceOver
  navigation while keeping the existing named image chooser action.
- Closed the WebKit upload-test gap with actual multipart requests to disposable
  loopback receivers. All image cases now run in Chromium and WebKit, including
  zoom-out/JPEG equality and pending-upload account switching.
- Restricted authenticated QA preflight to the designated isolated API/browser,
  rejecting other local stacks and credential/query/path-bearing URLs.
- Bounded production smoke requests and removed advice to deploy without an
  approved compatibility rollout. Fresh checks: 91 unit/contracts and 118
  synthetic browsers pass. Real local Auth/VoiceOver and hosted release gates
  remain open; no deployment or publication occurred.

## Unreleased — October 24, 2026

- Corrected Profile Zoom: 100% is fitted and initial, lower values genuinely
  zoom out, and 200% is twice fitted size. The earlier offset scale was wrong.
- Kept preview and saved JPEG aligned below 100%, with matching neutral margins,
  bounded positioning and a guard against saving an empty 0% image.

## Unreleased — October 23, 2026

- Added visible Zoom scale markers; their initial offset interpretation was
  rejected by the owner and superseded by the October 24 correction above.
- Followed up on the owner's failed audible crop check: replaced the custom
  application-role preview keyboard surface with native Zoom/Horizontal/Vertical
  sliders, directional values and image-load focus. Added responsive/fitted-axis
  and WebKit keyboard checks. Dragging/JPEG geometry are unchanged. Actual
  VoiceOver retest remains open; this is not a claimed screen-reader pass.
- Ended the unsuccessful phonetic-label experiment and restored meaningful
  accessible names. Recorded pronunciation as an unresolved compatibility issue.
- Fixed duplicate task presentation when a refresh precedes a confirmed save
  callback; Home and the task list now replace the matching confirmed graph.
- Fixed the member-loading state when reselecting the current Collab and
  invitation keyboard-focus loss. Kept atomic success/error announcement targets
  mounted, without adding visible explanatory text.
- Added spoken crop-position values and zoom percentages, busy-control guards,
  and regressions for save/refresh races, focus movement and signed-out history.
- Fresh local checks: 85 unit/contracts, 100 synthetic browser cases and 14 real
  local authenticated cases pass. Native audible/device and hosted acceptance
  remain separate. No mirror promotion, commit, push or deployment.

### Earlier pronunciation trial (superseded)

- Trialled owner-approved “too doo” accessible alternatives after “to-do” was
  still pronounced incorrectly. Visible branding and user content are unchanged;
  actual VoiceOver pronunciation remains pending, not an automated-test pass.

## Unreleased — October 22, 2026

- Recorded owner-passed VoiceOver headings, editor label and cancel-focus checks.
  Added English spoken alternatives for core navigation/capture labels while
  preserving visible toDō branding and user text. Audible pronunciation still
  needs owner confirmation. Local baseline is 82 tests; product review 26 cases.
  Following the owner's failed spoken retest, the singular alternative now uses
  “to-do” rather than “to do”; actual pronunciation remains unconfirmed.
- Completed authenticated Safari task capture/edit/reload, Back/Forward,
  completion/reopen and Account/Profile/Settings review on the guarded QA build.
- Fixed maximum-length username wrapping and narrow grid overflow in Profile,
  Account and Settings. Added editor focus, opener return and valid labelling.
- Added keyboard crop positioning and focus restoration. Preview and JPEG now
  use the same bounded rectangle, avoiding empty edges and preview mismatch.
  Added four geometry regressions (80 unit/contracts).
- Applied existing tonal yellow/green tokens with ink text to affected actions;
  product review now has 24 cases and private-image coverage six. Operated
  VoiceOver remains an open human check.
- Fixed Collab keyboard/selection semantics, selected-list fallback after leaving,
  and immediate roster refresh after a confirmed membership change.
- Guarded Collab mutation handlers when access is known read-only or an action
  is busy, including a form opened before an entitlement transition.
- Improved passkey-button legibility with the existing soft-yellow/ink palette;
  added light/dark and six-theme contrast checks in Chromium/WebKit.
- Added real local invitation, task assignment/member edit, outsider denial and
  revocation verification. Corrected the fixture's reuse of signed-out sessions
  and disabled automatic failure accessibility snapshots for credentialed tests.
- Added 14 synthetic Collab cases; initial product review expanded to 18 before
  the Safari follow-up above increased it to 24.
  The final consolidated real local suite now passes 14/14 with zero skipped.
- Fixed the manual QA launcher dropping env-file overrides through Node --run.
  The new local-only launcher verifies the actual served backend URL/key, rejects
  privileged keys and strips fixture credentials before starting the child.
  Added five launcher regressions (76 at that checkpoint, 80 after geometry tests);
  the mistaken preview was stopped and does
  not count as authenticated Safari acceptance. Hosted auth gates are unchanged.
  Exact outcomes, repeat commands and remaining Safari/screen-reader steps are in
  `docs/WebLocalReleaseAcceptance-2026-10-22.md`.
- All work and verification are local-only. No mirror, native/Shared source,
  production, Git index, commit, push, deployment or paid-service change occurred.

## Unreleased — October 19, 2026

- Aligned Web password sign-in with the existing shared username/password/TOTP
  function. The returning form no longer asks for private email or offers an
  email-code fallback; setup email verification remains separate.
- Added bounded request/SDK validation and cancellation/account-switch guards.
  Accepted sessions still pass the existing recovery Status, MFA, profile/UUID
  and entitlement boundaries before protected data can load.
- Added ten password unit tests and ten browser regressions for failures,
  throttling, malformed/AAL1 responses, cancellation and stale/mismatched users.
- Both copies pass 71 unit/contracts, typecheck/build/lint; the release mirror
  passes all 13 real local authenticated cases through the final SDK guard.
  Per-copy browser and Safari scope is recorded in the readiness ledger.
- Checked actual Safari's signed-out flow, keyboard focus, responsive widths
  and enlarged-zoom scrolling/navigation. Authenticated device acceptance remains.
- Reconciled stale email-OTP documentation with current Shared source (7/780).
  Hosted configuration/delivery was not newly verified. No backend/native source,
  commit, push, deployment, paid resource or production data was changed.

## Unreleased — October 18, 2026

- Reconciled the approved Web source into the selected `ToDo/ToDo/Web` root,
  preserved its installed guidelines/local environment, and mirrored the reviewed
  result into the synced Web package. No native or Shared backend source changed.
- Closed read-only mutation gaps in Home capture, editor submission, profile
  upload, account data actions, notification preferences and calendar controls.
  Active-page entitlement refresh now handles expiry/renewal without stale results.
- Preserved due instants and IANA zones, normalized finite/continuous recurrence
  and clearing, and rejected nonexistent DST times rather than shifting them.
- Fixed narrow Tags input sizing. Added Chromium/WebKit coverage for responsive
  routes, long text, focus, reduced motion, enlarged text and DST input.
- Corrected Realtime browser fixtures to the installed array wire protocol and
  made runtime exceptions fail product review.
- Verified both current Web copies: 61 unit/contracts plus typecheck/build/lint,
  13 real local authenticated cases and 14 Chromium/WebKit review cases.
  Actual Safari signed-out rendering was observed; further native Safari/device
  acceptance, shared-auth alignment and hosted gates remain open.
- Saved the source manifest, algorithm record and exact remaining owner steps.
  No commit, push, deployment, paid resource or production mutation occurred.

### Earlier local verification checkpoint — previous development copy

- Fixed Web creation of ToDos, Tags and Collabs under the existing RLS model:
  inserts now use client UUIDs followed by a separate authorized read.
- Fixed successful empty mutation responses being treated as client errors.
  Detail saves, relation updates and lifecycle operations retain admission checks.
- Expanded real local browser verification to 4/4 in both copies: task
  attributes/edit/reload/reconnect/archive/reopen/restore/delete and private
  image crop/upload, shared reads, write denials, revocation and account switches.
  Temporary fixtures are cleaned up and the owner's prior image restored.
- Both copies pass typecheck/build/lint and 55 unit/contracts. No backend
  policy, native source, deployment or payment change was made.

- Verified the local fixture helper and existing private account configuration
  in both Web copies. Setup is restricted to the designated loopback QA
  project, with synthetic verified email, TOTP and a seven-day test entitlement.
- Both copies pass 34/34 mocked authentication/recovery/deletion browser checks
  and 5/5 mocked private-image checks after the request-guard fix.
- Recorded remaining integration/hosted gates without publishing credentials.
  No hosted change, charge, commit, push or deployment was performed.

## Unreleased — October 15, 2026

- Closed the local Shared database gate with the reviewed anonymous Collab
  EXECUTE privilege migration; the full local contract suite reports 228/228.
  The forward migration is applied only in the disposable local QA database.
- Restarted the isolated local QA project and verified its 56-migration state.
  Web public, private-avatar, and recovery/deletion browser suites remain green;
  authenticated checks still await a disposable local user/TOTP fixture.
- Recorded the local Mailpit email-delivery limitation and no-charge test path.
  No production migration, hosted service, real purchase, commit, or deployment
  was performed.

## Unreleased — October 14, 2026

- Hardened the authenticated browser-test preflight to reject hosted Supabase
  and browser URLs before credentials are used. Added loopback acceptance and
  remote-target rejection tests in both Web copies. This closes an unsafe
  test-launch path.
- Verified the owner-started local QA stack has the complete 55-migration
  source through the active-principal guard. Both Web copies pass the public
  browser suite (5/5), private-avatar suite (5/5), and recovery/deletion suite
  (32/32); Supabase was blanked for public checks and focused suites use mocks.
  Authenticated integration is still blocked by failing Shared DB contracts
  and the missing disposable fixture. No remote target was used.
- Added explicit deleted-principal Status denial and private-avatar revocation
  regressions. Existing Web admission remains closed for the backend's 42501
  response; no new browser recovery authority or runtime bypass was added.
- Recorded completed Shared source promotion and local active-principal
  verification. Hosted old-JWT REST/Storage, concurrent deletion and current
  devices remain release gates; source tests are not rollout approval.

## Unreleased — October 12, 2026

- Added strict read-only own-account recovery Status admission before profile,
  entitlement and account-data access. Locked zero-factor and stale-AAL2
  sessions, malformed/contradictory replies and unavailable RPCs remain gated.
- Closed PASSWORD_RECOVERY and initial session-restoration presentation gaps.
  Account-scoped requests recheck Status; restrictions revoke private image
  bytes and discard pending results. Focus/reconnect checks preserve valid
  action generations instead of cancelling confirmation dialogs.
- Required explicit deleted:true before completing Web account deletion;
  unsuccessful or stale replies cannot sign out another account or pretend
  cleanup finished. No destructive automatic retry was added.
- Corrected Data Controls guidance to distinguish native authenticator setup
  from Web challenges of an existing factor.
- Added admission/deletion unit tests and expanded mocked browser checks.
  Shared CORS handling and a retention recommendation were requested with
  owner authorization. The owner-approved criteria-based security-marker
  disclosure is saved in Privacy/Terms; remaining legal review, backend staging and real
  authenticated/integration checks remain open. Nothing deployed.

## Unreleased — October 9, 2026

- Added **Lost access to your authenticator?** at the MFA challenge, with
  instructions to complete recovery in the installed native app and the
  `security@iamshift.dev` contact for accounts without a verified email.
  Opening guidance preserves the session/UUID and sends no recovery OTP.
- Blocked protected route mounting and early Realtime subscriptions before
  account resolution. Fresh verified TOTP factors require AAL2 even when
  cached factor metadata is stale; refresh and delayed callbacks stay gated.
- Removed unused legacy Web credential/factor/provider management handlers.
  Existing TOTP challenge and status-only Account Security remain available.
- Aligned normal email sign-in with the read-only confirmed seven-digit hosted
  OTP setting, kept TOTP at six digits, and fixed the form reset after sending
  or rejecting an email code.
- Added unit and isolated browser coverage for recovery, account/storage
  preservation, protected direct URLs, refresh, multiple tabs, stale callbacks,
  email retry, and successful TOTP verification.
- Recorded the remaining native recovery backend/Status verification gate.
  Source-only Shared work is conditionally owner-authorized; production remains
  unapproved. Work remains
  local and unreleased; no native app or Shared backend behavior was changed.

## Unreleased — October 5, 2026

- Scoped avatar-saving state to the current account session. A pending upload
  from an earlier account no longer blocks the newly signed-in account's own
  image save, and an earlier completion cannot clear a newer save's state.
- Added a browser regression for switching accounts during a pending upload.
  Both Web copies pass typecheck, production build, all 34 unit/contract tests,
  lint, and the three isolated private-avatar browser checks. The synced public
  suite passes its five public checks; real authenticated tests still need the
  disposable local fixture.
- Updated draft privacy disclosures for private profile-image Storage and
  accepted-Collab access. Owner legal approval remains open.
- Updated the completion runbook with current local evidence and the Shared
  source/test reconciliation follow-up. Work is saved; no release was executed.

## Unreleased — October 3, 2026

- Adopted the deployed private `profile-images` contract: read `avatar_path`,
  validate canonical owner UUID paths, and download JPEG bytes with the current
  Supabase session for the owner and supported Collab member views.
- Replaced public avatar URLs with shared temporary browser blob URLs, bounded
  memory caching, request cancellation, and cleanup on image/account changes.
  Image refresh rechecks authorization and never falls back to public URLs.
- Kept cropped uploads as JPEG upserts to `<lowercase UUID>/avatar.jpg`, updated
  `profiles.avatar_path`, and explicitly cleared `avatar_url`. Stale account
  responses cannot replace the current profile or retain image-editor drafts.
- Added private-image unit and installed-SDK tests plus mocked browser coverage
  for consistent display, upload, denial, sign-out, and account switching.
- Made dedicated authenticated browser checks fail clearly when fixture values
  are missing, and corrected an ambiguous sign-in-button selector.
- Saved a detailed Web completion runbook. Hosted-account/RLS checks and
  deployment remain pending; no release was performed for this work.

## Unreleased — post-upload Web work

### September 10, 2026

- Simplified empty ToDo and detail surfaces so they do not add instructional
  copy when a user has intentionally left a ToDo without extra attributes.
- Hardened Web Push notification clicks to accept only same-origin destinations
  and made the service worker claim its scope immediately after registration.
- Added a public browser contract check for malformed app-handoff links so they
  stay on the local invalid boundary without attempting an exchange.
- Reworked About’s “Made with Intention” links into quiet logo rows with
  explicit external arrows instead of boxed dashboard-style cards.
- Confirmed the live host still serves the prior build (`/handoff` is 404 and
  the deployed service worker predates the latest hardening); deployment remains
  intentionally pending.
- Corrected Account Security so Web no longer infers password enrollment from
  email verification; password ownership remains native-app managed.
- Hardened Web Push payload parsing so null or non-object JSON falls back to a
  safe reminder instead of breaking notification delivery.
- Added iCalendar `RRULE` output for recurring ToDos, preserving the existing
  recurrence unit, interval, finite-count, and end-date choices in private
  calendar feeds.
- Made Push subscription detection and disable cleanup use a scoped service
  worker lookup, avoiding an indefinite wait when the browser has removed the
  worker.
- Bound the Notifications connection indicator to the current signed-in user
  and endpoint, preventing a browser subscription from another account being
  shown as connected after an account switch.
- Reconciled the standalone local Web repository (seven commits ahead of its
  remote) with the monorepo Web payload; source parity is now verified aside
  from generated/runtime files and synced-only deployment metadata.
- Added a read-only `verify:production` command that checks the live root,
  handoff route, hardened service worker, and Apple/Android association files
  together after deployment.

The reconciled Web 3.1 payload is included in synced monorepo commit `c38e524`
(“feat: align v3.1 Apple Android and Web foundations”). A separate Web-only
follow-up commit adds the Cloudflare build helper that was missing from that
payload; the follow-up has not yet been pushed or deployed.

- Added server-authoritative `granted`, `readOnly`, `paused`, and `denied`
  entitlement states, including read-only mutation blocking.
- Closed a read-only access gap so Collab creation, invitations, membership
  changes, rename, deletion, and leave actions are disabled when Web access is
  not fully granted.
- Extended that read-only boundary to Tags, Archives, and Trash so task-data
  edits, restore, and permanent deletion are disabled consistently.
- Extended the same protection to the personal ToDo reset action in Data
  Controls while preserving account export and deletion access.
- Included the Collabs detail route in the browser’s native inter-view
  transition boundary.
- Corrected Privacy and Terms disclosures so Web describes native-owned
  credential/factor management accurately.
- Added a tracked `.env.e2e.example` and documented disposable-account setup
  for the authenticated Playwright gate; real credentials remain ignored.
- Added browser Push subscription revocation, including server-side inactive
  marking and local browser unsubscribe, so disabling reminder alerts cleans
  up both sides of the registration.
- Added debounced Supabase Realtime invalidation for ToDos, NanoDos, Tags,
  relations, and Collabs, with authoritative refetch fallback on browser
  focus, reconnect, restore, visibility return, and token refresh.
- Added a browser-native `/account/collabs` management view for member lists,
  email invitations, invitation accept/decline/cancel, owner removal, and
  member self-leave using the existing secured Supabase collaboration RPCs;
  owners can also rename/delete Collabs, copy protected invitation links, and
  see the account's collaboration limit.
- Moved credential and factor enrollment/management responsibility to native
  apps while keeping Web sign-in challenges and Account Security status
  reporting available. Added stale unverified TOTP-factor recovery and a
  blocking TOTP challenge before protected account data loads.
- Added the native-app-to-Web `/handoff` route, one-time exchange flow, safe
  same-origin return paths, cancellation/expiry/replay handling, and Apple,
  Android, and Supabase operator documentation.
- Added the `web_app_handoff_requests` migration and deployed
  `todo-auth-handoff` Edge Function contract in the linked Supabase project.
- Verified the deployed calendar and Web Push functions reject missing or
  invalid credentials and unsupported methods with their expected responses;
  valid-feed rendering and background delivery remain operator checks.
- Added a follow-up migration and contract test that make Web Push/calendar
  table grants explicit for browser and service-role access.
- Added a dedicated Collab membership database contract covering RLS, guarded
  invitation/member RPCs, client grants, and pending-invitation uniqueness.
- Added contract coverage for entitlement states, the handoff route, and the
  handoff database schema. Local Web checks pass: typecheck, build, lint,
  rendered tests (18/18), and public browser smoke (5/5). The expanded local
  Supabase pgTAP/RLS run now passes 96/96, including Collab membership and Web
  integration-grants contracts.

## 3.1 Web

- Added server-authoritative full, read-only grace, paused, and denied Web access
  states, plus debounced realtime invalidation for synced task and Collab data.

### Foundation and navigation

- Established the TypeScript/Vinext Web package and Cloudflare Worker boundary
  for `https://do.yourtodo.today`.
- Added responsive application shell, browser-native routes, direct URLs,
  browser Back/Forward behavior, loading/empty/error/setup states, and reduced
  motion handling.
- Added the shared toDō typography, color roles, spacing, icon, and profile
  image rules without introducing a component library's visual identity.

### Authentication and access

- Added Apple and Google Supabase OAuth.
- Added username-first account resolution, returning sessions, provider
  account boundaries, migration handling, and account-mismatch protection.
- Added toDō+ entitlement gating through the effective entitlement view.

### ToDos

- Added authenticated retrieval and presentation of ToDos, NanoDos, Tags, and
  accessible Collabs.
- Added ToDo creation and editing for titles, notes, due dates/times, reminder
  intent, recurrence, Tags, NanoDos, and Collab assignment.
- Added completion, reopening, archive, trash, restore, permanent deletion,
  and browser-native detail routes.
- Added search, filters, sorting, grouping, Stats, onboarding, Account/Profile,
  and Settings subviews.

### Account and data controls

- Added profile-image selection, square crop finalization, and consistent
  image presentation across Web account surfaces.
- Added JSON export, personal ToDo reset, and account-deletion controls.
- Added browser-stored appearance, behavior, tag, notification, and trash
  preferences.

### Web integrations

- Added Web Push service-worker registration, VAPID public-key handling,
  subscription persistence, permission controls, and notification-click
  routing.
- Added private calendar-feed token creation and revocation controls.
- Added explicit, timeout-bounded Calendar Feed URL copy progress,
  confirmation, and failure feedback.
- Applied a follow-up calendar-token migration that qualifies the `pgcrypto`
  extension functions used by the security-definer RPC, resolving hosted
  Calendar token creation.

## Deliberate 3.1 boundaries

- Collabs are intentionally scoped in Web 3.1: load and create shared lists,
  assign ToDos, view members, send and resolve invitations, copy protected
  invitation links, remove members, leave, rename, delete, and present the
  server-provided collaboration limit. Rich role administration, owner
  transfer, and Collab-specific notification workflows remain deferred.
- Web Push registration and calendar-feed controls exist, but production
  delivery, scheduling, browser/device coverage, and calendar-client
  compatibility remain verification work.
- The Web client does not claim offline-first editing, Realtime synchronization,
  or automatic conflict resolution. Active surfaces now have an explicit
  refetch policy for confirmed mutations, browser focus, reconnect, page
  restore, visibility return, and access-token refresh.
- Privacy Policy and Terms of Use remain internal review drafts until the legal
  copy and service disclosures are finalized.

## Not claimed by this Web changelog

This file does not claim native-only voice entry, custom audio delivery,
widgets, Live Activities, Apple Watch behavior, or Mac-specific behavior.

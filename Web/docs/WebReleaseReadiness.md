# toDō Web 3.1 release readiness

**Status:** Internal development build. Not approved for public deployment.

**November 29:** [Candidate verification and promotion preflight](WebReleaseCandidate-2026-11-29.md):
91 local unit/rendered contracts and all five built-Worker smoke checks pass.
The manual VoiceOver retest remains open but does not hold up preparation.
Publication is still blocked by Shared backend compatibility; the November 28
read-only check reconfirmed nine pending migrations and missing mandatory
account Status/password sign-in. No mirror write or deployment occurred.

**October 14 cost constraint:** No option requiring a payment charge is approved.
The Android check-in confirmed that both Free project slots are occupied.
Proceed with isolated local integration and emulator/browser QA under
[Web-No-Charge-Release-Plan.md](Web-No-Charge-Release-Plan.md). Additional hosted
staging, paid branches/upgrades and billing attachments are excluded.

This document is the current release gate for the Web product. It reconciles
the attached blockers register with the implementation in this repository.
The blockers register is a status and requirements source; it is not an
instruction to claim unfinished work as complete.

The feature-by-feature status ledger is maintained in
[`WebFeatureMatrix.md`](WebFeatureMatrix.md); this document keeps the
operator-verifiable release gates and evidence.

## Verification evidence

**October 28 — preserved local QA recovered; real suite green**

- Restored only vanished local inspection/password-function files and started
  the existing stopped Edge Runtime. Database/Storage/fixture survived; no reset
  or migration. Renewed the expired dedicated local test grant only.
- Fixed a stale Zoom test selector; the full real suite passes 14/14, zero skips,
  with checked cleanup and original avatar preserved. Fresh lint/typecheck pass.
- Runtime source is unchanged from October 27. Its 91-unit/118-synthetic/build
  results remain dated evidence, not repeated runs. Guarded preview is available
  for actual VoiceOver, which is the next human gate. No mirror/hosted/native
  mutation, commit/push/deployment. [Current handoff](WebReleaseFollowUp-2026-10-28.md).

**October 27 — pending-issue closure and fresh release preflight**

- Fixed image decode/encoding errors, duplicate preparation, late encoding after
  image replacement/unmount and the duplicate native file action. The corrected
  100%-fitted zoom/padded JPEG behavior remains unchanged.
- WebKit uploads now use actual multipart bytes in a disposable loopback
  receiver; all image cases run in both engines. Fresh lint/typecheck/build,
  91 unit/contracts and 118 synthetic browser cases pass: images 24, Collabs 18,
  auth/recovery 45, product 26, public 5. No real-account or audible pass is inferred.
- Real local acceptance is waiting on Docker and restoration of the vanished
  temporary QA directory/config. Existing private fixture files are preserved.
  Preflight now rejects other local stacks instead of accepting any loopback API.
- Read-only hosted checks confirm 49/58 migrations, nine pending, missing Status
  and hook functions, and no username-password-sign-in/mfa-recovery/google-play-
  reconcile handler. Current active function versions do not establish source
  compatibility or authenticated runtime acceptance. No hosted mutation occurred.
- Public checks: root and associations pass; handoff is 404 and the old service
  worker lacks hardening. Web-only deployment must not precede its backend.
- No mirror promotion/build, native/Shared edits, paid services, commit, push or
  deployment. [Current evidence, handoff draft and exact next steps](WebReleaseFollowUp-2026-10-27.md).

**October 24 — corrected fitted size and real profile zoom-out**

- Owner rejected the offset interpretation. 100% is now fitted/initial, below
  100% genuinely reduces the image, and 200% is twice fitted size. Matching
  preview/JPEG destination geometry paints neutral margins; 0% cannot save.
- Current checks are recorded in WebLocalReleaseAcceptance-2026-10-24.md.
  Actual Profile slider speech remains pending owner confirmation. No native,
  Shared/backend, mirror, hosted, commit, push or deployment action occurred.

**October 23 — requested 0–200% Zoom presentation**

- This offset interpretation was rejected and superseded on October 24.
- Zoom now uses 0% fitted, 100% at 2x fitted size and 200% at 3x, with matching
  markers/native values/value text. Crop/JPEG bounds and backend are unchanged.
- Fresh local lint/typecheck/build, 85 unit/contracts, 12 scoped image/editor and
  five public browser cases pass. Isolated-page announcement success is not yet
  an explicit actual Profile VoiceOver pass. No mirror/hosted/native changes,
  commit, push or deployment. See the current October 23 acceptance record.

**Later October 23 — actual crop failure and native-control correction**

- Owner clarified the whole editor goes silent after both ordinary-arrow and
  pointer adjustment. Prepared a temporary account-free native-versus-formatted
  slider comparison outside release assets; actual human results are pending.
  Runtime product source is unchanged pending evidence, not another guessed fix.
- Subsequent owner retest: initial native-slider announcements work, but speech
  stops after adjusting values. The human gate remains failed. Two diagnostic
  Chromium/WebKit keyboard cases preserve original input identity, focus and
  accessible names/values; they do not prove actual VoiceOver behavior. Adjustment
  method and continued control navigation need clarification before another fix.
- Owner reports that Profile/cancel narration works, but crop positioning/Zoom
  are not announced. Earlier DOM tests did not close this human failure.
- Replaced the application-role keyboard preview with native Zoom, Horizontal
  position and Vertical position sliders, directional value text and image-load
  focus. Dragging, geometry/JPEG and account/private-image boundaries remain.
- Fresh local lint/typecheck/build, 85 unit/contracts, 12 scoped image/editor,
  26 product and five public browser checks pass. WebKit byte-upload mocks are
  not valid acceptance evidence; actual VoiceOver retest remains required.
- No mirror, native/backend, hosted change, commit, push or deployment occurred.
  Full details and current input fingerprint are in the October 23 acceptance record.

**October 23, 2026 — final local cleanup/accessibility follow-up**

- Restored meaningful accessible labels after the owner ended phonetic trials.
  Pronunciation remains a compatibility finding, not a pass. Visible branding,
  task data and browser title are unchanged.
- Reproduced and fixed refresh-before-save-callback duplicate task rows in
  Chromium/WebKit. Fixed same-Collab loading and invitation keyboard-focus loss;
  added atomic feedback targets and crop position/zoom semantics.
- Fresh lint/typecheck/build, 85 unit/contracts and 100 synthetic browser cases
  pass: Collabs 18, images 6, auth/recovery 45, product review 26 and public 5.
  The real isolated local suite passes 14/14, zero skipped. No new hosted,
  native-device, actual VoiceOver or policy-wide acceptance is claimed.
- Clean-server runs did not repeat the concurrent-renderer warning. Its earlier
  hot-update occurrence is not evidence to modify framework dependencies; the
  independently reproduced duplicate-key bug has a deterministic regression.
- Saved only in the selected local tree. No mirror edit/build, commit/push,
  deployment, backend policy change, paid service or authentication preference
  change. See [current evidence and owner steps](WebLocalReleaseAcceptance-2026-10-23.md).

**October 23, 2026 — controlled speech-hint trial, local only**

- Owner reports the hyphenated label still sounds like “tuh-dow.” The finding
  remains open. Approved a “too doo” text alternative without changing visual
  spelling, user data, the browser title or VoiceOver preferences. This is not
  a programmatic phoneme override. Fresh checks and the new candidate fingerprint
  are recorded in WebLocalReleaseAcceptance-2026-10-22.md; older totals below
  retain their original scope. No mirror promotion, commit or deployment.

**October 22, 2026 — local-only functional/accessibility acceptance**

- Local lint/typecheck/build and 82/82 unit/contracts pass. Synthetic suites pass
  14/14 Collab, 44/44 auth/recovery, 6/6 private-image, 26/26 product-review and
  5/5 public checks. New theme contrast checks cover rest/hover in light/dark.
- The final consolidated real local suite passes 14/14, zero skipped, including
  invitation/shared-task/member-edit/outsider/revocation and the cache/order fix.
- Fixed Collab semantics, selection fallback, confirmed roster invalidation and
  known read-only/busy handler admission. No shared authorization was changed.
- Actual Safari review exposed and closed long-username clipping, missing editor
  focus/return, invalid editor labelling and pointer-only/inaccurate crop preview.
  Crop preview/JPEG now share bounded geometry; selected accent controls use
  existing tonal backgrounds and ink text. No visible explanatory copy was added.
- Existing QA data/fixture survived Docker restart; only vanished temporary
  inspection/function files were restored. No database reset/migration occurred.
- The older selected `.env.e2e` remains unused; the known disposable fixture was
  loaded from its existing owner-only location, not copied or printed.
- The attempted manual Safari sign-in exposed a launcher configuration defect:
  `node --env-file ... --run dev` did not propagate the QA override to its child.
  The actual compiled client targeted hosted Supabase. That preview was stopped;
  no manual local acceptance is claimed. A guarded local-only `dev:qa` launcher
  and five regressions now validate the actual served target before sign-in.
  The guarded preview has now verified the local URL/key and is bound only to
  127.0.0.1:3000. The owner then privately completed the disposable password/TOTP
  login. Authenticated Safari 27.2/macOS 27.2 task/Account/Profile/Settings review,
  Profile 320/768/1280 reflow, exact 200% zoom, crop keyboard/cancel and sign-out/
  Back/direct-URL gating passed. The original wrong-target attempt is not a pass.
- The owner passed physical VoiceOver Headings / Editor label / Cancel focus.
  Incorrect brand pronunciation remains a finding: core authored labels now use
  English spoken alternatives while preserving visible toDō spelling, with owner
  speech retest pending. Remaining manual crop/Collab/feedback/signed-out checks
  are not closed by these three passes. No full screen-reader pass or WCAG
  certification is claimed. The real 14-case run above predates this label-only
  change; it was not rerun as part of the pronunciation check.
- The owner reported that spaced “to do” still pronounced incorrectly and
  requested hyphenated “to-do.” That refinement now passes the local 82-test
  baseline, four focused name/focus browser cases and five public cases. The
  preceding full 95-case synthetic run is earlier evidence, not a new rerun.
  Actual hyphenated speech remains unconfirmed; broad Safari inspection was
  blocked due to unrelated private tabs, and the restriction was not bypassed.
- Cleanup removed only the review-created task; one pre-existing task and original
  avatar state were preserved. The signed-out QA window received a close request,
  the preview server stopped, and automated temporary actor/Tag/Collab counts are zero.
- No mirrored source/build/test or publication action occurred. Older per-copy
  totals below are dated history, not a claim this increment is mirrored.
- See [the local acceptance record and owner steps](WebLocalReleaseAcceptance-2026-10-22.md).

**October 19, 2026 — password contract alignment (supersedes older auth/config descriptions)**

- Web now submits username/password/six-digit TOTP together to the existing
  server-only password function. No private-email lookup, direct password grant,
  returning email-code fallback or Web factor management was introduced.
- Token structure is screened before normal SDK validation/persistence; existing
  recovery Status, MFA, UUID/profile and entitlement admission still authorize
  access. Cancellation, account changes, late SDK bodies and timeouts stay gated.
- Both copies pass 71/71 unit/contracts, typecheck, production build and lint.
  Both final copies also pass 44/44 mocked auth/recovery, 5/5 private-image,
  14/14 Chromium/WebKit product-review and 5/5 public browser cases.
  The final release-mirror source passes 13/13 real local authenticated cases,
  zero skipped. The selected copy's earlier 13/13 predates the narrow final SDK
  guard; the mirror's final real run verifies that guard against the same source.
- Actual Safari signed-out username/method/password navigation, visible focus,
  320/768/1280 responsive widths and enlarged-zoom scrolling/back controls were
  checked. No real credentials were submitted there. Authenticated Safari,
  physical-device and screen-reader acceptance remain open.
- Canonical and synced Shared source now both specify email OTP 7/780;
  TOTP remains six digits. This supersedes the old source-drift claim and is
  not a new hosted-settings observation.
- Local aggregate checks found zero leftover synthetic tasks, Tags, Collabs
  and temporary profiles after real QA. The owner fixture/image were retained.
- Public production verification was not executed: approval review was
  unavailable due to its usage limit. This was not bypassed and is not evidence
  of a live failure. No commit, push, deployment, paid resource, canonical
  Shared/native edit or production mutation occurred.
- See [the exact password slice and remaining steps](WebPasswordAuthentication.md).
  Earlier dated entries below retain their historical scope.

**October 18, 2026 — selected-root reconciliation and expanded verification**

- Current development root: `ToDo/ToDo/Web`. Release mirror:
  `Open Source/ToDo/Web`. Previous `ToDo/Web` remains an unchanged reference.
  Installed guidelines and local environments were preserved; no Git repository
  was initialized in the development root.
- Both current copies pass typecheck, production build, lint and 61/61
  unit/contracts. Both pass 13/13 real local authenticated tests, zero skipped,
  and 14/14 Chromium/WebKit product-review tests.
- Both also pass 5/5 public browser, 34/34 recovery/deletion and 5/5 private-image
  mocked browser regressions. Final local cleanup counts are recorded in the
  reconciliation report; no real user data was used.
- Real entitlement coverage includes active, billing grace, expired/revoked
  read-only, elapsed grace, none and legacy; active expiry/renewal refresh and
  task preservation. Previously missed Home and account-backed Settings
  mutation paths are now disabled/guarded in read-only mode.
- Real schedule persistence covers Chicago/Kolkata leap-day instants, zones,
  finite/continuous metadata and clearing. Unit/browser edges cover invalid
  dates/counts/zones, month ends and DST gap/overlap behavior. No Web recurrence
  generation or hosted calendar delivery is claimed.
- Product review covers 320/768/1280 widths, nineteen routes, long content,
  editor/Back behavior, keyboard disclosure/focus, enlarged text/reduced motion,
  paused/error gating and DST-gap rejection with no runtime exceptions.
- Actual Safari rendered the signed-out dark-mode page. Further UI interaction
  failed with noWindowsAvailable; authenticated/native Safari and full
  device/screen-reader/zoom acceptance remain open, distinct from WebKit.
- Current Web email/password-then-TOTP still differs from the newer shared
  server-only username/password/TOTP session contract. This is explicitly
  recorded as a release gate, not an approved compatibility exception.
- See [the reconciliation record](WebReconciliationAndVerification.md),
  [file manifest](WebReconciliationManifest.md) and [Web algorithms](WebAlgorithms.md).
  Earlier checkpoints below retain their historical scope/counts. No deployment.

**October 18, 2026 — final focused Web regression check**

- Both copies pass 34/34 mocked authentication/recovery/deletion cases and
  5/5 mocked private-image cases after the request-guard fix.
- The real local suite remains 4/4 in each copy, with 55/55 unit/contracts,
  typecheck/build/lint passing. Direct Node Playwright invocation was required
  for nested local Docker/CLI discovery in the agent's environment; the same
  fixture preflight and local-only protections were retained.
- Updated both copies' changelog, feature matrix and release runbooks to
  distinguish completed local checks from hosted/device acceptance. No
  commit, push, deployment, backend policy change or paid resource was used.

**October 17, 2026 — local task/image integration gate passed**

- Development and synced Web each pass four real local authenticated tests
  with zero skips: password/TOTP, protected export, task attributes/edit/
  lifecycle/reconnect, and browser crop/upload with owner/member/outsider/
  revoked-member image access. Existing owner fixtures were preserved; all
  temporary tasks, Tags, Collabs and member accounts were cleaned up.
- Fixed Web insert-and-return RLS conflicts with separate authorized reads,
  and successful bodyless responses being rebuilt with an invalid body.
  Shared policies, grants and native apps were not changed.
- Both copies pass typecheck, production build, lint and 55/55 unit/contracts.
  Credentials remain in ignored owner-only .env.e2e; service credentials are
  never placed in browser configuration.
- Further entitlement, recurrence/time-zone and hosted/device checks remain
  open. See [local verification evidence](WebLocalAuthenticatedVerification.md)
  for the exact scope and repeatable commands. No deployment occurred.

**October 15, 2026 — historical fixture checkpoint (superseded October 17)**

- The owner-preserved local QA stack restarted at
  `/private/tmp/ToDoLocalSupabaseIntegration20261014`, project
  `todo-local-qa-20261014`. API is loopback `127.0.0.1:57201`, DB `57202`,
  Mailpit `57206`, Edge inspector `57207`. The existing ToDo stack remains
  untouched. Image proxy and pooler remain stopped; Auth, PostgREST, Storage,
  Realtime, Studio, Edge Runtime and Mailpit are available.
- Read-only local migration listing confirms 56 migrations applied through
  `20261015044534_fix_collab_anonymous_execute_privileges.sql`; its file hash
  matches canonical, synced and QA Shared copies. Shared reports 228/228 SQL
  tests plus local Auth/Edge checks passing. Hosted SMTP, Firebase credentials,
  gateway CORS, and production delivery remain unverified.
- The local QA DB has zero Auth users and profiles. Both Web copies lack
  `.env.e2e`. Local signInWithOtp returns success but Mailpit receives no
  message, and Web intentionally cannot enroll TOTP. The credentialed browser
  gate therefore needs a local-only test fixture with verified synthetic email,
  username/password, verified TOTP, and a non-purchase entitlement. No
  production account or real purchase is needed.
- The local Auth redirect allow-list still includes the production origin, but
  OAuth is disabled; keep this test pass loopback/password/TOTP only.
- Both Web copies pass `npm test` (52/52), lint, public browser checks (5/5),
  private-avatar checks (5/5), and recovery/deletion checks (32/32). Public
  browser checks ran with Supabase blanked; focused suites are mocked. Two
  authenticated tests remain skipped. Nothing was deployed or charged.

**October 14, 2026 — historical pre-restart checkpoint (superseded October 15)**

- The owner restored Docker and started isolated Supabase project
  `todo-local-qa-20261014` at
  `/private/tmp/ToDoLocalSupabaseIntegration20261014`. API is loopback
  `127.0.0.1:57201`, DB `57202`, Mailpit `57206`, inspector `57207`.
  Container labels confirm the workdir; the existing ToDo stack on 54321–54327
  remains untouched. Android's reserved 55440–55449/55884 range does not
  conflict.
- All 55 local migrations are applied through
  `20261013090000_require_active_account_principals.sql`, matching the synced
  Shared migration source. Functions match except installed node_modules.
  Realtime, image proxy, Studio, analytics, vector and pooler are currently
  stopped. The local auth redirect allow-list still contains the production Web
  origin; keep all current checks loopback/password/TOTP only.
- The recorded Shared database run is red (137 assertions across 12 files):
  invalid factor enum and UUID fixtures, unexpected Collab RPC privilege,
  missing AAL2 test context, direct Storage-table cleanup denial, and
  location/reminder fixture/assertion mismatches. Do not create account
  fixtures or claim Web/backend integration until Shared resolves these.
- Added a loopback-only guard to the authenticated browser-test preflight.
  Regression tests prove local URLs pass, hosted Supabase/Playwright targets
  fail before browser startup, and hosted URL values are not echoed. The dev
  `.env.local` is remote; the authenticated command was verified to stop safely.
- Both Web copies pass `npm test` (52/52), lint, public browser tests (5/5),
  private-avatar browser tests (5/5), and recovery/deletion browser tests
  (32/32). Public checks ran with Supabase env values blank; focused suites use
  mocks and an invalid fake host. The general suite has two account tests
  skipped, and real local auth/data checks remain blocked by the Shared database
  failures and disposable fixture. No hosted service, deployment, or billing
  action occurred.

**October 14, 2026 — active-principal compatibility checkpoint**

- The Shared owner reports source promotion and fresh local verification of
  the existing forward active-principal fix: 108 SQL assertions, 99 Deno cases
  and nine entrypoint type-checks. Migration/test/fixture hashes match all three
  source copies. No duplicate migration or hosted action occurred in Web.
- Live-account Status wire states are unchanged. Deleted/nonexistent callers
  deny with 42501. Web's existing non-success response handling stays closed,
  without loading profiles/entitlements/data or returning an earlier AAL2 state.
- Focused mocked Web coverage includes that exact denial and revocation of
  already-rendered private avatar bytes. It is not evidence of hosted old-JWT
  rejection; direct REST/Storage, concurrent deletion and real devices remain
  acceptance gates after separately approved rollout.
- The previous source-promotion blocker is closed locally. There is no approved
  staging project/rollout yet, and the disposable Web fixture remains required.
- Web's focused mocked suites pass 32 recovery/auth cases and five avatar cases,
  including the deleted-principal denial and revocation of cached bytes. The
  runtime admission implementation did not change for this contract update.

**October 12, 2026 — recovery/deletion release-gap implementation**

- Strict own-account Status admission is implemented locally before account
  resolution and account REST/Storage/protected-function requests. The consumer
  exposes no native recovery management. Missing RPC remains a rollout blocker,
  not a reason to fall back to factor count or cached AAL2.
- PASSWORD_RECOVERY and initial session-restoration presentation gaps are
  closed. Focus/online/visibility/pageshow recheck Status without cancelling a
  valid confirmation flow; restrictions revoke image bytes and stale responses.
- Account deletion requires explicit deleted:true and current-account binding.
  Data Controls correctly directs authenticator enrollment to native apps.
- The owner approved the exact criteria-based security-marker disclosure;
  Privacy/Terms save it with October 12 revision metadata. Approval covers copy,
  not a marker TTL/purge or deployment. Other policy-wide review remains open.
- Shared reports the CORS endpoint source/tests complete locally. Its older
  synced destination still needs the complete recovery/deletion dependency
  closure, tests and source promotion. Hosted gateway/browser acceptance is
  pending. See [WebBackendCompatibilityReview.md](WebBackendCompatibilityReview.md).
- Mocked tests are not real auth/RLS/device evidence. The disposable .env.e2e
  preflight still reports four missing account fields; two real tests remain open.
- Development and synced candidates pass TypeScript, production build and all
  49 unit/contracts on the final source. Lint passes. The synced recovery/
  deletion browser suite passes 31/31 on the final candidate; private-avatar
  checks pass 4/4 and public checks pass 5/5 in both copies, with two fixture-
  dependent account tests skipped. Verified sources are mirrored. Final source
  paths and the remaining operator gates are in the completion runbook.

**Checked October 9, 2026 — native-only Web recovery guidance**

- Web's recovery action remains at the MFA challenge and changes presentation
  only. It requests/collects/verifies no recovery code, preserves session/UUID,
  and exposes no protected account reads/subscriptions before MFA. Direct
  Settings URLs now share the same unresolved-session boundary.
- Fresh verified TOTP factors gate stale cached metadata. Refresh/reload/tabs
  and delayed callbacks remain restricted. Unused Web credential/factor/provider
  management handlers were removed; Account Security remains status-only.
- Read-only hosted Auth config confirmed seven-digit email OTPs and 780-second
  expiry. Web's ordinary email input matches that length; TOTP stays six.
  Canonical local 7/600 and synced Shared 6/600 need deliberate owner alignment.
- Recovery UX tests pass all ten isolated cases on the final synced source;
  unit/contracts pass 36/36 in both copies, with type/build and lint passing.
  Synced public browser checks pass 5/5 and avatar regressions pass 3/3.
  Real authenticated fixtures remain absent, so mocked checks do not close the
  hosted/native release gate. See [`WebAuthenticatorRecovery.md`](WebAuthenticatorRecovery.md).
- Apple coordination confirmed replacement enrollment requires AAL2 with an
  existing verified factor; email recovery is AAL1. Native completion remains
  blocked on implementation/verification of its server-owned lock/removal
  contract and stable own-UUID Status response. The owner conditionally approved
  source-only work without a paid Supabase upgrade; production remains unapproved.
  No native app, Shared source, or hosted setting was changed by this Web work.
- The exact Shared recovery source contract is
  `ToDo/Docs/MFARecoveryBackendContract.md`: lock-before-removal migration,
  private UUID-owned recovery state, and native `mfa-recovery` Begin/Status/
  Complete. Web's future own-account Status gate depends on its approval and
  availability; no speculative backend operation was implemented.
- Authorized Apple coordination supplied fresh hosted avatar metadata:
  private bucket, applied `20260927130000`, two avatar paths with zero missing
  matching objects, and one remaining legacy URL reference for Shared review.
  Its source test now has corrected folder arguments and 21 row-authorization
  checks; actual execution/real-account RLS results remain to be reported.

**Checked October 5, 2026 — saved local Web work**

- Development and synced Web copies pass `npm test`: TypeScript, production
  build, and all 34 unit/contract tests, including 16 private-avatar tests.
  Both copies pass lint and all three isolated private-avatar browser checks.
  The synced public browser suite passes 5/5; two opt-in account tests are
  skipped by that general suite.
- The dedicated authenticated command fails explicitly because `.env.e2e`
  is absent. The synced copy also needs its ignored browser-safe `.env.local`.
  Two actual authenticated passes are required to close this gate.
- Owner and supported Collab images use canonical `avatar_path` and
  authenticated Storage downloads. JPEG upsert clears `avatar_url`; image
  bytes and pending-save state are account-scoped. A pending older-account
  upload cannot block a newer account's save or overwrite its state.
- Product source and test parity are verified across the two copies; local
  credentials/generated files and synced-only deployment metadata remain
  separate. Updated factual profile-image disclosures remain subject to owner
  legal review.
- Read-only Shared inspection found the deployed private-avatar migration
  reference absent from the synced Shared tree, plus a local test helper-input
  mismatch. No backend files were edited and no current backend test pass is
  claimed. Exact Shared and owner steps are in
  [`WebReleaseCompletion.md`](WebReleaseCompletion.md).
- Work remains saved locally. No commit, GitHub push, deployment, or release
  was executed in this task. The September 25 live-site result below is
  historical and does not verify the current saved build.

**Checked September 25, 2026**

- Re-verified the synced Web release candidate on September 25: TypeScript,
  production build, and rendered contracts pass (`npm test`, 18/18); lint
  passes; public Playwright browser checks pass (5/5). The two authenticated
  Playwright checks remain skipped until the disposable `.env.e2e` fixture is
  configured.
- Compared the standalone development Web tree with the synced monorepo Web
  tree. Product source, tests, package manifests, and `.env.e2e.example` match.
  Local `.env.local` and generated Vinext/TypeScript state are intentionally
  excluded; the synced-only Cloudflare `public/_headers` and monorepo release
  documentation are retained.
- Re-ran read-only production verification on September 25: the Web root and
  Apple/Android association files return 200, `/handoff` returns 404, and
  `/sw.js` returns the old 1,094-byte payload without the required hardening.
  GitHub push and Cloudflare deployment remain pending; rerun
  `npm run verify:production` after the approved deployment.

- Read-only live-host check: `/` and `/sw.js` return 200, while `/handoff`
  returns 404 and the live service worker does not yet contain the latest
  same-origin/claiming hardening. The current synced Web payload is therefore
  not deployed yet.
- Reconciled September 10, 2026: the standalone local Web repository and the
  monorepo Web source now match aside from generated/runtime files and
  synced-only deployment metadata. The standalone local Web suite and the
  synced Web suite both pass.
- Passed: Web TypeScript compilation, lint, production build, rendered-route
  and browser-boundary tests (18/18), and whitespace validation.
- Added August 24, 2026: Playwright browser smoke coverage for the
  username-first provider reveal, direct route responses, legal-page boundary,
  nested Settings URLs, and malformed app-handoff links (5/5 public checks).
  The suite is local and non-mutating.
- Added August 27, 2026: the shared Web link boundary disables Vinext RSC
  prefetching, which prevents the deployed mixed-chunk `ee is not a function`
  runtime error from firing before navigation. The local browser suite now
  asserts that primary routes emit no console errors. The fix is present in
  the reconciled local and synced payload; the live browser console regression
  check remains part of the next approved deployment's browser/device matrix.
- Added August 29, 2026: the Web primary-auth slice now includes verified-email
  code entry, email/password fallback, passkey sign-in, existing MFA
  challenges, and Account Security status-only reporting. Credential and factor
  enrollment/management remain native-app responsibilities.
- Added September 9, 2026: Web now blocks resolved account data behind an
  enrolled TOTP challenge, keeps Account Security status-only, and leaves
  authenticator, passkey, password, and provider management to native apps.
  Existing Web sign-in challenges and `aal2` enforcement remain supported.
- Added September 5, 2026: native-app credential changes continue through the
  Supabase reauthentication code when the session is no longer recent; Web
  Account Security reports passkey status without management controls.
- Added September 5, 2026: the opt-in Playwright release layer can verify a
  disposable account's password-plus-TOTP sign-in, toDō+ entitlement, protected
  route access, and JSON export without storing credentials or mutating data.
- Added September 8, 2026: Web entitlement handling now distinguishes full
  access, the server-provided read-only grace window, paused access, and denied
  access. Read-only mode keeps remote records visible while disabling task
  creation, editing, completion, archive, trash, restore, and deletion.
- Added September 8, 2026: active Web surfaces subscribe to Supabase Realtime
  invalidation for task, NanoDo, Tag, relation, and Collab changes, with a
  debounced authoritative snapshot refresh. Browser focus, reconnect, page
  restore, visibility, and token refresh remain fallback refresh triggers.
- Added September 10, 2026: the shared `web_app_handoff_requests` migration is
  applied and `todo-auth-handoff` is active in the linked Supabase project.
  Production CORS, unauthenticated rejection, and malformed-value smoke checks
  pass. The Web `/handoff` route is present in synced monorepo commit
  `c38e524`, but is not yet pushed/deployed to the live Cloudflare build;
  native-app integration testing remains pending.
- Added September 10, 2026: production calendar-feed and Web Push smoke checks
  pass for method and authentication boundaries (missing calendar token: 401,
  invalid token: 410, wrong Push method: 405, missing Push secret: 401).
  Valid-feed rendering now carries the existing ToDo recurrence rules into
  iCalendar output; browser subscription delivery, stale-subscription cleanup,
  and calendar-client refresh remain functional tests.
- Verified September 10, 2026: the updated calendar-feed Edge Function passes
  Deno type checking in the root local, standalone shared, and synced shared
  Supabase copies.
- Added September 10, 2026: a follow-up Web integration-grants migration makes
  browser and service-role table privileges explicit for Push subscriptions,
  queued events, reminder deduplication, and calendar-feed metadata. It is
  applied to the linked project.
- Added September 10, 2026: a follow-up calendar-token migration qualifies the
  `pgcrypto` extension functions used by the security-definer RPC. It is
  applied to the linked project and covered by the local 98-test suites. The
  hosted Calendar switch can now be retested against the corrected RPC.
- Operator-confirmed August 31, 2026: hosted Supabase Auth has been configured
  for the account-security work. Remaining Auth gates are platform behavior,
  passkey-origin verification, MFA challenge coverage, and production delivery;
  the Dashboard setup itself should not be repeated.
- Passed: Web Push and calendar-feed Edge Function type checks with Deno.
- Passed: sync webhook authorization tests (5/5), including fail-closed
  missing-secret behavior, rotation, legacy bearer compatibility, and invalid
  credentials.
- Added September 10, 2026: a dedicated Collab membership contract now covers
  the shared-list RLS boundaries, invitation/member RPCs, authenticated grants,
  and pending-invitation uniqueness. The expanded local suite now passes 96/96
  tests, including this contract.
- Added September 10, 2026: the Web integration-grants migration is applied to
  the linked project and its contract passes in the local suite.
- Added September 10, 2026: Notifications now exposes a Web Push disable path
  that unsubscribes the browser and marks the matching server subscription
  inactive. Background delivery and stale-subscription cleanup still require
  production browser testing.
- Verified September 10, 2026: the Notifications connection indicator now
  requires an active server subscription for the current account and browser
  endpoint, including after an account switch.
- Added September 10, 2026: `npm run verify:production` provides a single
  read-only post-deployment check for the Web root, `/handoff`, the hardened
  service worker, and both platform association files. Against the current
  deployment it reports the expected `/handoff` and service-worker failures.
- Added September 10, 2026: the Web Push service worker now claims its scope
  immediately and constrains notification-click destinations to this origin.
- Passed August 23, 2026: local Supabase pgTAP/RLS suite (47/47). The four
  local Vault-configuration warnings are expected: the local environment does
  not contain the production sync-webhook secrets, and the trigger correctly
  fails closed without them.
- Confirmed in source: the Web client contains only browser-safe Supabase and
  VAPID public-key configuration; no service-role, VAPID private key, or
  webhook secret is referenced by browser code.
- Confirmed in source: the Android Digital Asset Links declaration is public
  and uses the exact Google Play App Signing identity for
  `dev.iamshift.toDo.android`. It includes both
  `delegate_permission/common.handle_all_urls` for Android App Links and
  `delegate_permission/common.get_login_creds` for Credential Manager/passkey
  credential sharing.
- Confirmed in source: the canonical Web Push/calendar migration and both
  related Edge Functions are present in the linked Supabase checkout.
- Verified August 24, 2026 from the authenticated Supabase CLI: the linked
  project has active `todo-web-push` and `todo-calendar-feed` functions, and
  the required VAPID and Web Push webhook secret names are configured. Secret
  values were not read or exposed.
- Verified August 24, 2026 over HTTPS: `https://do.yourtodo.today/` returned
  `200`, confirming that the intended custom hostname currently resolves to a
  live Web deployment.
- Verified September 6, 2026 over production HTTPS:
  `https://do.yourtodo.today/.well-known/assetlinks.json` returned `200` with
  `application/json`, no redirect, package `dev.iamshift.toDo.android`, the
  Google Play App Signing certificate fingerprint, and both Android App Links
  and Credential Manager relations. Android device-level App Links and passkey
  verification remain pending.

## Latest linked Supabase result

**Last confirmed September 10, 2026**

The linked migration catalog was confirmed aligned through
`20260910130000_fix_web_calendar_token_extension_qualification.sql`, and the
`todo-auth-handoff` Edge Function is active. The corrected calendar-token RPC is
now available to authenticated Web clients.

The following checks could not be completed from this environment:

- Authenticated Supabase data/RLS checks and valid Push/calendar delivery still
  require a disposable toDō+ account, a real browser permission grant, and a
  calendar client. These checks must not use production personal data.
- Production Push and calendar delivery have not yet been functionally tested
  from a real browser and calendar client.

## Implemented in the current Web codebase

- TypeScript/Vinext foundation, Cloudflare Worker configuration, responsive
  shell, semantic routes, browser Back/Forward handling, and explicit
  loading, empty, error, setup, unauthenticated, and entitlement states.
- Supabase browser boundary using only the project URL and publishable key.
- Username-first account resolution, account-setup verified-email code entry,
  server-only username/password/TOTP, passkey entry points, Apple/Google backup OAuth,
  returning-session handling, provider account boundaries, migration handling,
  and mismatch protection.
- toDō+ access gating through `current_account_entitlements`.
- Authenticated ToDo retrieval and presentation.
- ToDo create/edit/complete/reopen/archive/trash/restore/permanent-delete
  flows, with notes, due dates/times, reminder intent, recurrence, Tags,
  NanoDos, and Collab assignment.
- Basic Collabs: load existing Collabs, create a Collab, and assign ToDos.
- Collab membership slice: view members, send email invitations, accept or
  decline incoming invitations, cancel outgoing invitations, remove members as
  owner, leave as a member, rename/delete shared lists, copy protected
  invitation links, and view account collaboration limits.
- Account/Profile, profile-image crop finalization, Settings subviews,
  onboarding, Stats, JSON export, personal-data reset, and account-deletion
  controls.
- Web Push subscription registration and notification preference controls.
- Private calendar-feed token creation and revocation controls.
- Shared Web preference storage for ordering, grouping, reverse order, default
  due time, tag visibility, completion handling, appearance, and notification
  choices.
- Refetch after lifecycle mutations and on browser focus, reconnect, page
  restore, visibility return, and Supabase access-token refresh.
- Explicit partial-save recovery when the parent ToDo saves but NanoDos or Tag
  relations fail.

## Explicit 3.1 Collab contract

The Web 3.1 contract now includes the secured membership slice:

- included: existing Collab retrieval;
- included: Collab creation;
- included: assigning a ToDo to a Collab;
- included: member lists;
- included: email invitations and accept/decline/cancel actions;
- included: owner member removal and member self-leave;
- included: protected invitation-link copying and deep-link acceptance;
- included: owner rename/deletion and collaboration-limit presentation;
- deferred: richer role administration, owner transfer, and Collab-specific
  notifications.

The UI and public-facing Web documentation must not imply that the deferred
membership workflows are available.

## Release gates still open

### Production integrations

- Deploy the local Web handoff route and run the native-app → Web flow with a
  disposable account. Verify approval binding, two-minute expiry,
  cancellation, one-time exchange, replay rejection, and safe return paths.

- Verify the deployed Web Push path with the configured production VAPID
  values, background delivery while the site is closed, multiple
  browsers/devices, denied
  permission, stale-subscription cleanup, notification deep links, and failure
  logging.
- Verify the private calendar-feed endpoint with valid, invalid, and revoked
  tokens, calendar-client refresh, due dates/times, time zones, deleted ToDos,
  recurring ToDos, and bearer-link security.

### Data integrity and session behavior

- Local behavior is defined for network loss during save, reconnect, stale
  tabs, remote deletion, and expired authentication: confirmed reads remain
  authoritative, active views refetch when the browser becomes active again,
  and a failed detail-graph save is surfaced as a partial-save error with an
  explicit reload action.
- Cross-platform simultaneous edits and conflict resolution remain last-write
  wins at the remote API boundary; offline-first persistence is intentionally
  not claimed for Web 3.1. Realtime invalidation reduces stale views but does
  not replace server-authoritative reads or conflict policy.
- Validate authorized and unauthorized production-equivalent RLS operations
  for personal ToDos, Collabs, NanoDos, Tags, lifecycle changes, reset, and
  account deletion.

### Functional browser coverage

The opt-in authenticated Playwright layer covers combined password/TOTP session
setup, seven entitlement variants, protected routes/export, task attributes and
lifecycle/reconnect, private images and time-zone/recurrence metadata. Local
mock review adds responsive and failure paths. Real OAuth/passkeys, broader
Collab workflows, reset/delete, Push, calendar-client controls and hosted/device
session behavior remain acceptance gates.
The automated public and authenticated smoke layers do not replace the full
production matrix.

### Authentication configuration and assurance

- Operator-confirmed complete: the aligned hosted Supabase Auth settings cover
  email confirmation, manual identity linking, eight-character minimum
  passwords, secure password changes, email codes, and
  TOTP enrollment/verification. The live behavior still needs the disposable
  account/browser verification below.
- The latest recorded hosted email setting is seven digits/780 seconds;
  canonical and synced source agree as of October 19. Recheck hosted settings
  under the coordinated rollout before release; do not use the old 6/600 notes.
- Configure production SMTP before email verification or recovery is opened to
  non-team addresses.
- Finalize and enable Passkeys only after the relying-party ID and Web, iOS,
  and Android origins are fixed. Changing the relying-party ID invalidates
  existing passkeys.
- Verify the Web MFA challenge and `aal2` enforcement with a disposable account
  in each supported browser before public release.
- Configure SMS only after the messaging provider, rate limits, costs, and
  recovery policy are approved.

### Legal and public-release readiness

- Finalize Privacy Policy and Terms of Use.
- Verify Web Push, calendar-feed, export, deletion, entitlement, and
  third-party-service disclosures.
- Remove the internal-review wording from the legal shell only after that
  review is complete.
- Obtain separate public-release approval before publishing the currently
  internal Worker beyond the development audience.

### Operator sequence for the remaining external checks

1. Completed: authenticate the CLI, validate the local pgTAP/RLS suite, apply
   `20260821130000_add_relation_tombstone_key.sql`, and verify the linked
   migration catalog is aligned.

2. Completed: deploy `todo-web-push` and `todo-calendar-feed`, and configure
   the production VAPID and Web Push webhook secrets. Never place those private
   values in `Web/.env.local` or Cloudflare browser-exposed variables.

3. Completed September 6, 2026: the Cloudflare Worker is bound to
   `do.yourtodo.today`; authenticated Wrangler deployment, the custom-domain
   trigger, HTTPS response, and Digital Asset Links endpoint were verified.

4. Completed September 10, 2026: started Docker, ran the expanded local
   database suite (including the Collab membership and Web integration-grants
   contracts), applied `20260910120000_harden_web_integration_grants.sql`, and
   applied the calendar-token extension-qualification migration with linked
   push.

5. Source reconciliation and release checks completed: the verified local Web
   handoff/Collab slice is in synced monorepo commit `c38e524`; the standalone
   Web suite and synced Web suite passed. A separate Web-only follow-up commit
   tracks the Cloudflare build helper discovered missing from that commit. The
   GitHub push and Cloudflare deployment remain pending.

6. Execute the authenticated browser/device matrix for OAuth, toDō+ gating,
   RLS, Push, calendar feeds, deletion/export, responsive routes, session
   expiry, and reconnect behavior. Record the results before requesting
   deployment approval.

## Next phase order

1. Retest the authenticated Web Calendar switch against the linked Supabase
   project.
2. Validate production-equivalent RLS and deployed Push/calendar paths.
3. Extend the Playwright suite with the authenticated matrix.
4. Finalize legal copy and perform a release review.
5. Prepare the combined all-platform commit, request deployment approval, and
   configure the Cloudflare custom domain.

Additional named themes and richer desktop multi-column presentation remain
post-3.1 enhancements and should not delay these gates.

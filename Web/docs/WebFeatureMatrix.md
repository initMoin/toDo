# toDō Web 3.1 feature matrix

October 28: local QA restoration and real-account reacceptance are complete for
all 14 existing cases, zero skips. Temporary data is cleaned and prior avatar
preserved. Actual VoiceOver and hosted/publication gates remain separate; see
[today's evidence](WebReleaseFollowUp-2026-10-28.md). No source promotion occurred.

October 27 current evidence: baseline 91 and synthetic browser matrix 118 pass.
WebKit upload exclusions are closed with actual local multipart bytes; all 24
image cases run across Chromium/WebKit. Image error/encoding lifetime fixes are
saved. Real local reacceptance awaits Docker/QA restoration; audible Profile and
hosted gates stay open. Read-only hosted preflight reconfirms the missing shared
security/password dependencies. See [current next steps](WebReleaseFollowUp-2026-10-27.md).
All older totals below retain their dated scope, not current hosted acceptance.

October 24 superseding profile evidence: corrected 100%-fitted initial Zoom,
real zoom-out below 100% and 200% at 2x, with matching padded preview/JPEG.
Fresh baseline 87, scoped image checks 13 and public checks 5 pass. Actual slider
speech remains pending owner confirmation; see WebLocalReleaseAcceptance-2026-10-24.md.
Earlier consolidated totals below belong to their original source candidates.

This is the Web-only release ledger. “Implemented” means the behavior exists
in the active local Web source and has a local contract or
rendered test where practical. “Verification pending” means the code exists,
but it still needs a real disposable account, browser/device, calendar client,
or approved production deployment. Native-only work is recorded so it is not
mistaken for a Web gap.
October 22 changes are local-only; the release mirror may lag. Build/test there
is prohibited by the current owner instruction. Older mirrored results are history.

October 23 superseding evidence: local baseline 85, synthetic browser cases 100,
real local cases 14/14 with no skips. Meaningful accessible names are restored;
pronunciation is a recorded compatibility limitation. Crop feedback, Collab
focus/state and signed-out history have automated checks, not a new audible
VoiceOver pass. See [current acceptance](WebLocalReleaseAcceptance-2026-10-23.md).

Later crop follow-up: owner feedback failed the custom crop's audible operation.
Native Zoom/Horizontal/Vertical sliders now replace that keyboard region. Fresh
scoped checks pass; actual audible retest and real Safari/WebKit upload remain
open. The preceding consolidated counts are not a new run on this correction.

| Area | Status | Evidence or remaining check |
| --- | --- | --- |
| TypeScript/Vinext, Worker, responsive shell, routing | Implemented | `npm test`, `npm run lint`, direct-route browser smoke |
| Username-first sign-in, account-setup email verification, password/TOTP, passkey entry, Apple/Google backup OAuth | Password contract aligned locally; hosted/provider verification pending | Server-only password/TOTP bootstrap, no email lookup/direct password fallback; verify hosted CORS and native-configured providers/passkeys separately |
| Existing MFA challenge and `aal2` protection | Real local browser verification passed; hosted/device verification pending | Password/TOTP and protected route checks pass in both Web copies; broader browsers still required |
| Lost-authenticator guidance at the MFA challenge | Implemented and locally verified; native/hosted verification pending | Native-only instructions; no Web recovery OTP/session/factor operation; isolated browser coverage for UUID/storage preservation, data gating and normal TOTP success |
| Read-only own-account recovery Status admission | Implemented locally; compatible backend staging pending | Strict unlocked/none/no-operation parsing; Auth callbacks including PASSWORD_RECOVERY, request-boundary checks, focus/reconnect and stale-result revocation; no missing-RPC fallback |
| Credential, factor, and provider enrollment/management | Native-only by contract | Web reports status and challenges existing factors; native app flows own changes |
| toDō+ full, read-only grace, paused, and denied access | Local variants and transitions passed; hosted acceptance pending | Seven real local grant variants, expiry/renewal refresh and preserved records; mocked paused/error gates |
| ToDo retrieval, create/edit, completion, archive, trash, restore, permanent delete | Core real local lifecycle passed; hosted/edge cases pending | Browser creation/edit/reload/reconnect/archive/reopen and Trash restore/delete; trash entry staged through owner API |
| Notes, due date/time, reminder intent, recurrence, Tags, NanoDos, Collab assignment | Core attributes and schedule edges passed locally; hosted/assignment cases pending | Chicago/Kolkata instants, zones, finite/continuous metadata and clearing; DST/leap/month-end validation; occurrence delivery and Collab assignment remain separate |
| Collab membership slice | Implemented; focused real-local and synthetic verification passed | Invitation creation/acceptance, shared assignment/member edit, outsider/non-owner denial and revocation; 14 keyboard/read-only/UI cases; email delivery and broader invitation edge cases remain open |
| Rich Collab roles, owner transfer, Collab-specific notifications | Deferred | Requires an approved shared product/backend contract |
| Account/Profile, image crop, Settings, Stats, onboarding | Local Chromium/WebKit and scoped authenticated Safari review passed; screen-reader/device acceptance remains | 26 product cases with maximum-length usernames, focus, contrast and authored spoken-name exposure; owner passed VoiceOver headings/editor-label/cancel-focus; pronunciation retest and other manual checks remain open |
| Private owner and Collab profile images | Real local browser/Storage permissions passed; hosted/device verification pending | Crop/JPEG upload, matching Profile/Account/Home bytes, accepted-member reads, outsider/write denials, revoked membership and account switches |
| JSON export, personal reset, account deletion | Real local export passed; reset/deletion integration and hosted checks pending | Recent-MFA JSON export passes in both copies; deletion still requires gateway/cross-cloud verification |
| Web Push registration and disable | Implemented; production delivery pending | Service worker and subscription boundary; verify permission, closed-site delivery, stale cleanup, and deep links |
| Private calendar feed | Implemented; production client verification pending | Token create/revoke, due fields, and iCalendar recurrence rules; verify valid/revoked feeds and calendar refresh |
| Native-app → Web authentication handoff | Implemented locally; deployment/native verification pending | `/handoff`, one-time exchange, expiry/cancel/replay; deploy then run Apple/Android matrix |
| Legal copy and public release approval | Pending | Finalize Privacy/Terms disclosures and obtain separate deployment approval |

## Current release blockers

October 22 [local acceptance record](WebLocalReleaseAcceptance-2026-10-22.md)
supersedes older local counts and Collab gaps for its exact tested cases.
The recorded authenticated Safari slice passed; operated screen-reader, physical
devices and broader hosted acceptance remain open. Browser-tree checks do not
close them, and no local pass authorizes deployment.

October 18 selected-root reconciliation supersedes the earlier checkpoint below:
see [current source and evidence](WebReconciliationAndVerification.md).
The expanded local suite covers entitlement variants, access transitions and
schedule persistence; Chromium/WebKit review is distinct from actual Safari.
October 19 source alignment with the shared username/password/TOTP contract is
complete. Compatible hosted deployment/CORS and device acceptance remain open;
no hosted approval is implied.

October 18: the local fixture and core authenticated browser gate is complete
in both copies (4/4, zero skips); typecheck/build/lint and 55 unit/contracts
pass. See [the exact scope](WebLocalAuthenticatedVerification.md). Task
attributes/lifecycle, owner/member/outsider/revoked-member images and reconnect
passed locally. Entitlement variants, recurrence/time zones and browser/device
review remain. SMTP, hosted CORS, Firebase credentials and actual deliveries
remain separate gates.

Native email recovery source work is owner-authorized under the no-paid-Supabase-
upgrade condition; its server-owned recovery lock, safe removal, and stable
own-account Status contract remain backend staging/verification gates. Shared
source promotion and active-principal hardening are locally verified. Web's
read-only consumer is implemented locally, but guidance/mocks do not close
hosted/native gates and production is unapproved. Missing Status keeps Web
closed. Shared deletion CORS and its complete synced source promotion are
locally verified; gateway and hosted stale-token acceptance remain open. Marker disclosure is
owner-approved and saved; remaining policy-wide review is pending. The
last hosted email OTP observation was seven digits/780 seconds. October 19
canonical and synced Shared source both match 7/780; hosted settings were not
freshly rechecked. Native-client acceptance remains separate.

1. Local entitlement/date and automated browser checks are complete for the
   recorded cases. Finish authenticated Safari/device and policy-wide review;
   prepare the compatible existing-backend rollout proposal for approval.
2. Review the saved Web source and changelog, then obtain separate authorization
   for commit/push and Cloudflare deployment. A connected main push may deploy.
3. After approved compatible backend and Web deployments, verify live endpoints
   and complete hosted Auth/RLS, recovery/deletion, handoff, Push and calendar
   acceptance. Obtain final public-release approval.

No browser secret, service-role key, VAPID private key, or webhook secret may
be placed in this package or its Cloudflare build variables.

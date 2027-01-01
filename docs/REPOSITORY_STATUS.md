## Campus Opportunities: initial profile matcher implementation — 2026-12-31 (historical snapshot)

- Added migration `20261231235900_opportunity_profile_eligibility_matcher.sql`: structured `eligibility_criteria` JSONB with a database validator, plus `student_eligibility_profiles` for optional matching attributes. The private profile table has RLS and authenticated users can read/insert/update only their own row; anon has no privileges and admins receive no direct profile-table access.
- Added `src/lib/opportunityEligibility.ts` with deterministic three-way screening: `eligible`, `not_eligible`, and `needs_info`. It supports exact normalized matches for nationality, residence country, university, faculty, department, course, level, study stage, NYSC and enrollment status; numeric age, CGPA (scale-normalized) and graduation-year checks; and explicit organiser/document follow-up checks. A known mismatch wins over missing fields; missing data is never treated as a mismatch.
- Added `src/components/opportunities/EligibilityProfilePanel.tsx` for optional private student details. The page replaces the self-confirmation checkbox with the profile matcher. Application and source links remain locked unless the result is `eligible`; expired records remain closed.
- Platform admins can edit structured criteria on pending and published opportunity cards. New submissions cannot be published until criteria are saved. Existing published records with empty criteria remain visible but their application links stay locked until an admin configures them.
- Important boundary: profile values are student-entered and are not independently document-verified. The matcher is profile-based screening, not proof of identity, CGPA, age or NYSC status. `manual_review` displays organiser/document checks as follow-up warnings after a profile match; it does not replace provider-side evidence validation.
- At this initial rollout, the production feed had **49 published opportunities** and **1 pending review**; the 1 January 2027 sections below supersede this count. Added official-source OTL Downstream Innovation Challenge 2027 (opens 26 Jan; closes 26 Mar), CIE Global Student Challenge 2027 (portal opens 5 Jan; closes 15 Mar or at 300 entries), and Federal Student Venture Capital Grant (no official closing date; 30-day freshness check only). Existing SmartChain Hackathon and Innovation Tour listings now have structured study-stage criteria plus follow-up checks. Additional structured rules now cover current high-priority scholarship, internship, graduate-role and job listings, including Femi Bewaji, ISEF, PTDF, NLNG, Shell, Renaissance, GREEN-STEM, SAP, Emerson, CLEEN, Brilliant Esystems, JP Wonders, Nile, PIN@20, OTL, S-VCG, and the current faculty/conference calls.
- At this initial rollout, 44 of 49 published records had structured criteria. This is a historical coverage snapshot, superseded by the stricter 1 January 2027 coverage and link-access figures below. Do not collect religion or gender merely to force opportunities through the matcher.
- Initial unit and static regression coverage was added in `src/lib/opportunityEligibility.test.ts` and `scripts/campus-opportunities-regression.mjs`; later server-side enforcement and exact-commit release results are recorded below.

## Campus Opportunities: server-side application-link enforcement — 2027-01-01

- Added `20270101160000_secure_opportunity_application_links.sql`. Student-facing authenticated clients no longer have SELECT privilege on `application_url` or `source_url`; they can read only the public opportunity metadata plus a generated `has_source_url` flag.
- Added `public.get_eligible_campus_opportunity_links(uuid)`, a security-definer RPC that rechecks the authenticated user's university scope, published status, deadline/expiry in Lagos time, event end time, and every structured profile criterion (nationality, residence, university, faculty, department, course, level, study stage, NYSC, enrollment, age, CGPA and graduation year) before releasing application/source URLs. Missing profile values and mismatches fail closed. Organiser-confirmed open-access listings are still subject to publication, expiry and university-scope checks.
- Added a separate `public.get_campus_opportunity_links(uuid)` for registry-backed admins; submitters can use it only for their own pending submissions. Anonymous users cannot execute either RPC. The browser now requests links through these RPCs and navigates only after the server approves.
- Live privilege verification: authenticated users have no table-level SELECT and no column SELECT on application/source URLs; safe metadata and `has_source_url` remain readable. Anonymous execution of the eligibility RPC is false. A temporary matching Femi Bewaji profile received one link row; the same listing rejected an unconfigured profile with a missing-nationality error. The Babcock Tech Week open-access path returned one row. A non-admin was denied the admin review-link RPC. All temporary profile data was rolled back; no URLs were included in verification output.
- Release verification for code commit `6daa2b1731ae4ed0d5455590601beb531102acc2`: Campus Plug CI `53150786585`, Browser E2E `53150786582`, Supabase deployment `53150786644`, GitHub Pages `53150786610`, and njsscan `53150786604` all passed. Database migration repair, `db push`, Edge Function deployment and endpoint verification all passed. The subsequent `6f3604fda2c2b10f741ee2a79bf71adca8d5280e` commit only updates documentation and conservative feed counts; its production-validation run is queued.
- This closes the table-read bypass, but profile values remain self-reported. The RPC proves the submitted profile matches the published rules; it does not independently verify a transcript, NYSC certificate, identity document or financial-need evidence.

## Campus Opportunities: January 2027 feed and open-access matching — 2027-01-01

- Production feed now has **54 published opportunities**, **1 pending review**, **48 records with structured screening criteria**, **1 explicit open-access event**, **0 published records missing expiry**, and **0 published records missing eligibility text**. Six listings remain locked: NextGen Innovation Challenge, Nestlé global vacancies, Abdulkabir Aliu Foundation's multiple scheme variants, ANFI's religious condition, Female Scholars Foundation's gender condition, and Limeswood's graduate programme because the official source does not name its top-five universities or numeric 2:1 threshold. Do not collect religion or gender to force these through the matcher.
- Added migration `20270101150000_opportunity_open_access_eligibility.sql`. It extends the database criteria validator with `open_access: true`, which is allowed only as a standalone access mode (optionally with `manual_review`) and cannot be combined with profile restrictions. The admin criteria editor exposes this explicitly; missing criteria still fails closed.
- The matcher now treats an organiser-confirmed open-access event as eligible without demanding irrelevant student profile attributes, while still showing registration, capacity and attendance caveats. Open access is not inferred automatically; a platform admin must set it after reviewing the official source.
- New official-source feed records: Africoders AI Build Challenge (free virtual event, 18–20 Jan, 18+); On the Edge 2027 (Babcock students; January opening date unannounced); Babcock Tech Week 2027 (21–25 Mar; public event page does not state profile restrictions); PAADC 9.0 (the official application page now confirms the 14 Jan 2027 deadline); and Limeswood Management Graduate Trainee Programme (Lagos, starts 4 Jan; 2:1 from top-five Nigerian university, NYSC completed by Nov 2025, age 23–25; application link deliberately locked until the unnamed top-five list and grading threshold can be screened).
- Corrected LASU 132nd Inaugural Lecture expiry to its event date (12 Jan). Rechecked the Lagos Studies Association call: the live official page now states 1 Jan 2027 as the abstract deadline, while an older newsletter extract showed 1 Dec 2026; the production record keeps the current official-page date and flags the discrepancy.
- Release verification for the previous matcher/feed commit `2ba0fcc30a619aee3198a5968339cdd22c715b48`: Campus Plug CI, Browser E2E, Production Validation, GitHub Pages deployment, Supabase deployment and njsscan all completed successfully. The open-access code, migration and regression updates are newer and must pass their own exact-HEAD workflow run before being called released.
- Regression coverage now includes explicit open-access evaluation, rejects open-access combined with profile restrictions, and checks database-side validation. Student-entered profile values remain unverified documents; provider-side evidence checks are still required.

## Campus Opportunities: expiry, eligibility gate and expanded feed — 2026-12-31

- Added `expires_at` with a production backfill: all 49 published listings now have an expiry. Confirmed application deadlines are used as expiry; rolling/no-deadline listings receive a 30-day editorial freshness expiry and must be re-verified to stay active.
- The opportunities feed automatically hides expired listings from the active view and exposes a **Show expired** filter. Expired records are labelled as deadline-passed, event-ended or needing re-verification. No cron or paid service is required; the date comparison runs in the client using Lagos time.
- Publishing requires non-empty eligibility text. The original checkbox self-attestation gate has since been replaced by the profile-based matcher documented in the section above; only records with configured criteria and a matching student profile unlock application links.
- Added official-source NLNG UGSS (31 Dec 2026 deadline) and Shell Nigeria SIWES (rolling, no published closing date).

## Campus Opportunities and secure moderation — 2026-12-30

**Historical snapshot on 30 December 2026: secure admin registry and opportunity feed were deployed with 53 published opportunities and one pending review. Current feed totals are recorded in the 1 January 2027 sections above. The first platform administrator is provisioned and verified.**

- Added `supabase/migrations/20261230210000_platform_admin_registry_and_opportunity_categories.sql`.
- Platform-admin identity now comes from `private.platform_admins`, not user-editable metadata or a client-supplied role. The private table has RLS enabled and no authenticated/anon table privileges; only `service_role` can provision or revoke membership.
- `private.is_platform_admin()` is the narrowly scoped security-definer lookup; the public RPC is security-invoker and returns only a boolean. Admin UI and database RLS use the same authoritative check. Timetable and Admin Console UI, plus the rental/refund Edge Functions, now use registry-backed authorization rather than JWT role labels.
- Added Jobs, Events & Lectures, Conferences and Workshops categories; retained scholarships, fellowships, internships, graduate programmes, grants, competitions and volunteering. Event-specific start/end timestamps and faculty/department labels are stored independently from application deadlines.
- The `/opportunities` UI checks the admin RPC before showing moderation controls. Pending submissions remain visible only to their author and registry-backed platform admins. Event submissions require a start date/time, validate the end time, and show event dates separately from application deadlines.
- Production feed: 49 published listings — 9 scholarships (including the JP Wonders undergraduate award, ANFI Foundation, Female Scholars Foundation, HillCity ESP, NLNG UGSS and AAF's institution-specific schemes); 6 internships (including Nestlé's rolling global internship opportunities); 4 graduate programmes (including Brilliant Esystems April 2027 cohort); 4 jobs; 3 campus events; 11 conferences; 7 competitions (including PIN@20, OTL Downstream Innovation Challenge 2027 and CIE Global Student Challenge 2027); 3 grants (including Onovemia's live application and S-VCG); 1 fellowship (Dr. Fola Aina Cohort 3); and 1 other learning opportunity (IBM SkillsBuild). The feed also includes NLNG UGSS and AAF's active 2026/27 institution-specific scholarship schemes (both close 31 Dec 2026), plus Shell Nigeria SIWES (rolling; Shell does not publish a closing date on its official page) and Brilliant Esystems' April 2027 graduate trainee cohort (applications open 11 Jan and close 19 Feb; official page retains stale 2026 callouts, so verify the 2027 window when it opens). Sixteen additional official-source records were added on 31 December 2026 with `submitted_by IS NULL`, `reviewed_by IS NULL`, source URLs and editorial verification notes. The two records closing on 31 December (Female Scholars Foundation and Dr. Fola Aina Fellowship) are deadline-sensitive; students should confirm the form remains open before submitting. ANFI closes 15 January 2027 (11:59 p.m. MST); PIN@20 closes 8 January 2027 (11:59 p.m. WAT); JP Wonders closes 15 February 2027 (11:59 p.m. Lagos time). IBM SkillsBuild and Nestlé are rolling/global opportunities without a single 2027 deadline. HillCity ESP and Onovemia's grant form do not publish a current deadline or confirmed award amount on the official pages reviewed. StudCO, Joseph O. Ezeagwula, MRS Oil and the generic Nestlé forwarded '2027 intake' were not added as standalone claims where the primary source, live cycle or eligibility could not be adequately verified; Femi Bewaji and Renaissance were already listed. The LSA 2027 conference record is retained; the current official page shows 1 Jan 2027 in both the heading and detailed submission section. A conflicting earlier search snippet suggested 1 Dec 2026, so the live organiser page is the source of record. One Greenpeg graduate-trainee candidate remains `pending_review` because its intake dates conflict; it is not included in the public feed.
- First platform administrator provisioned after explicit owner approval: `michaelkage9@gmail.com`. The Supabase Auth account exists and its email is confirmed; `private.platform_admins.active = true`. The grant records the owner approval, date and verified account in `grant_reason`; `granted_by` is null because no human operator Auth identity was supplied, rather than attributing the grant to a fabricated operator. `michaelayeni.dev@gmail.com` is not yet connected to Supabase Auth and has not been granted access. Live privilege check on 30 December: `anon` and `authenticated` have no table access; only `service_role` does. The server-only `is_platform_admin_for_user(uuid)` lookup is not executable by authenticated clients. Provisioning remains an operator-only action with a mandatory audit reason; there is no self-service or client-side role escalation.
- Supabase production migration and Edge Function deployment succeeded (workflow run `52831552714`); deployed `admin-gear-rentals`, `resolve-gear-rental-dispute` and `admin-refund-escrow` sources match `main`. GitHub Pages build, publish and smoke check succeeded (run `52832556770`). Campus Plug CI passed typecheck, security regression, platform-integrity regression, unit tests and production build (run `52834411312`). Supabase production deployment, including service-role and timetable migrations, succeeded (run `52834411430`); GitHub Pages publish succeeded (run `52834411254`). The secure-admin migration stack and Edge Function deployment are green on the prior implementation head. Production read-back confirms all 13 new editorial listings are published, the feed count is 27, and the live RLS/admin privilege checks passed. The date-only event display regression is included in Campus Opportunities tests. Exact-HEAD release checks on `f22a71069666dbe424b4ead33d150ae4b79ff6f0` are now complete: Campus Plug CI [52841709061](https://github.com/michaelkage/campus-plug67/actions/runs/52841709061), Browser E2E [52841709051](https://github.com/michaelkage/campus-plug67/actions/runs/52841709051), Production Validation [52841709105](https://github.com/michaelkage/campus-plug67/actions/runs/52841709105), GitHub Pages [52841709097](https://github.com/michaelkage/campus-plug67/actions/runs/52841709097), njsscan [52841709093](https://github.com/michaelkage/campus-plug67/actions/runs/52841709093) and AI Environment Runner [52841709047](https://github.com/michaelkage/campus-plug67/actions/runs/52841709047) all passed. Browser E2E completed the disposable Supabase escrow lifecycle and authenticated browser journey; Production Validation passed frontend, security, clean-migration/database, Edge Function compile and live production smoke jobs. No paid resources, projects or branches were created.

---

## Test-mode wallet funding environment guard — 2026-12-29

The published Pages workflow still points at production Supabase while using the
Paystack test public key. To prevent simulated money from becoming spendable production
wallet value, both `create-wallet-funding-intent` and `fund-wallet` now call the shared
server-side Paystack mode guard. A test secret is rejected unless
`PAYSTACK_WALLET_TEST_MODE_ENABLED=true`; the flag must remain unset in production and
may be enabled only on a separate staging project. Live keys continue through the normal
verification path. The guard returns no key material and does not inspect or expose the
secret value.

**Verification on commit `9d84d28518f6095dae41b4197e27cd4f88310eb2`:**
- Campus Plug CI [52572276692](https://github.com/michaelkage/campus-plug67/actions/runs/52572276692)
  passed, including the wallet funding security regression.
- GitHub Pages deployment [52572276688](https://github.com/michaelkage/campus-plug67/actions/runs/52572276688)
  passed.
- Production `create-wallet-funding-intent` is ACTIVE at v155 and `fund-wallet` is
  ACTIVE at v281. Both deployed entrypoints match `main` byte-for-byte, and the
  deployed bundle includes the shared mode-guard helper.
- Production Validation [52572276847](https://github.com/michaelkage/campus-plug67/actions/runs/52572276847)
  passed.
- Browser E2E [52572276915](https://github.com/michaelkage/campus-plug67/actions/runs/52572276915)
  passed.
- The full Supabase production deployment
  [52572276929](https://github.com/michaelkage/campus-plug67/actions/runs/52572276929)
  completed successfully.

No payment was initiated and no production wallet balance was changed. The test-mode
opt-in flag has not been enabled by this change; only an isolated staging project should
ever receive `PAYSTACK_WALLET_TEST_MODE_ENABLED=true`.

---

## Campus Wallet funding RPC mismatch — 2026-12-29

**Finding:** production's deployed `credit_wallet_funding_for_user(uuid,text,bigint)`
did not match the corrected migration already present in Git. Its live function body
inserted the Paystack text reference into `plug_credit_ledger.reference_id`, which is a
UUID column. The canonical fix migration `20261010120000` and later guard migration
`20261022143000` both use `v_intent.id`, but the live database function had reverted to
the older implementation from `044_wallet_service_credit.sql`.

Read-only production evidence:
- The live column type is `uuid`; the function parameter `p_reference` is `text`.
- The current live function body used `p_reference` in the ledger insert, so a new
  `WALLET-...` or `CPW-...` reference cannot be inserted into that column.
- Six historical intents are marked credited and each has a ledger row keyed by its
  funding-intent UUID. Four historical intents remain pending and have no matching
  wallet funding ledger row. This does not establish whether Paystack charged those
  four attempts.
- The service RPC is SECURITY DEFINER and currently executable only by `service_role`;
  that privilege boundary is preserved by the corrective migration.
- The wallet Edge Function verifies provider success, exact kobo amount, NGN currency,
  funding metadata type and authenticated owner before calling the RPC.

**Correction deployed:** commit `b88bae4b1cc1dddc36129af5c1d6fd33c0c6be83` added
`20261229150000_fix_wallet_funding_ledger_reference.sql`, moved the missing/non-pending
intent checks ahead of the Paystack API request, and added regression assertions for the
UUID mapping and service-role-only grant.

**Production verification:**
- Supabase migration history records `20261229150000` as applied.
- Production `credit_wallet_funding_for_user` now inserts `v_intent.id` into the UUID
  ledger reference. The live function was re-read after deployment.
- Production `fund-wallet` is ACTIVE at version 279; its deployed source matches the
  `main` file byte-for-byte.
- Supabase production deployment [52571253013](https://github.com/michaelkage/campus-plug67/actions/runs/52571253013)
  completed successfully.
- Campus Plug CI [52571253315](https://github.com/michaelkage/campus-plug67/actions/runs/52571253315)
  passed, including the wallet funding regression. GitHub Pages deployment
  [52571253048](https://github.com/michaelkage/campus-plug67/actions/runs/52571253048)
  passed. Production Validation's live path smoke and frontend validation also passed;
  its Supabase compile stage and Browser E2E were still running at the time of this
  update.

No payment was initiated, no wallet balance was changed, no historical pending intent
was modified, and no payout gate was touched. This repairs the database UUID mapping;
it does not yet prove a complete Paystack checkout or provider-backed credit.

**Environment boundary:** the public GitHub Pages workflow currently combines a
Paystack test public key with the production Supabase URL. A test checkout could write a
test-funded balance into production. Do not perform another top-up on the public site
until a separate staging Supabase project is connected. User confirms the configured
Paystack secret is test mode; the secret value was not read or exposed.

---

## Transfer reconciler compile repair and production deployment — 2026-12-29 — `c3d537722c57b65de74354ff0d36428ca350a9a1`

The transfer reconciler had a stale duplicate `const data = payload.data` declaration after the shared verifier result had already been assigned to `data`. This caused the deployed function to fail compilation/startup and the scheduled reconciliation job to return HTTP 503 / `BOOT_ERROR`. The obsolete declaration was removed; no payout logic or gates were changed.

**Production evidence:** Supabase `reconcile-paystack-transfers` is ACTIVE at version 91. Its deployed `index.ts` was fetched and compared byte-for-byte with the `main` source at this commit; the contents match exactly. The payout worker remains ACTIVE at version 90. Supabase deployment run [52503854494](https://github.com/michaelkage/campus-plug67/actions/runs/52503854494) completed successfully, including database migrations, Edge Function deployment and endpoint verification.

| Exact-HEAD workflow | Run | Result |
|---|---:|---|
| Campus Plug CI | [52503854497](https://github.com/michaelkage/campus-plug67/actions/runs/52503854497) | **Passed** — typecheck, security/platform-integrity regression, unit tests and production build. |
| Production Validation | [52503854415](https://github.com/michaelkage/campus-plug67/actions/runs/52503854415) | **Passed** — secret scan, Supabase validation, frontend validation and live production path smoke. |
| Browser E2E | [52503854493](https://github.com/michaelkage/campus-plug67/actions/runs/52503854493) | **Passed**. |
| Supabase production deployment | [52503854494](https://github.com/michaelkage/campus-plug67/actions/runs/52503854494) | **Passed** — deployed reconciler source exactly matches `main`. |
| GitHub Pages deployment | [52503854569](https://github.com/michaelkage/campus-plug67/actions/runs/52503854569) | **Passed**. |
| njsscan | [52503854595](https://github.com/michaelkage/campus-plug67/actions/runs/52503854595) | **Passed**. |
| AI Environment Runner | [52503854489](https://github.com/michaelkage/campus-plug67/actions/runs/52503854489) | **Passed**. |

**Live reconciler verification:** the failed reconciliation job from scheduled run [52476410101](https://github.com/michaelkage/campus-plug67/actions/runs/52476410101) was safely re-run after deployment (attempt 2, job [162446982120](https://github.com/michaelkage/campus-plug67/actions/runs/52476410101)). It called the currently deployed Edge Function and returned `{"success":true,"inspected":0,"results":[]}`; the job completed successfully. The payout job remained skipped. A separate read-only production SQL snapshot returned 0 transfer attempts, 0 active attempts, 0 successful attempts, 0 active verified recipients and 0 eligible released Paystack transactions. This confirms the reconciler endpoint starts and returns successfully against the live project with no pending transfer rows; it does not prove provider bank settlement or a real payout.

**Still pending:** an automatic scheduled reconciliation run after this deployment has not yet been observed. Earlier failures [52476410101](https://github.com/michaelkage/campus-plug67/actions/runs/52476410101), [52420217742](https://github.com/michaelkage/campus-plug67/actions/runs/52420217742) and [52341237527](https://github.com/michaelkage/campus-plug67/actions/runs/52341237527) were all on the pre-fix commit and are retained as historical failures. The payout submission job remained skipped by its independent repository-variable gate; no payout was sent. No live Paystack transfer, test-mode bank receipt or real-money movement was performed.

## Paystack transfer verification contract — 2026-12-28

A shared, side-effect-free `supabase/functions/_shared/paystack-transfer-provider.js` contract is used by both `process-paystack-payouts` and `reconcile-paystack-transfers`. It centralizes exact transfer reference, integer kobo amount, NGN currency and immutable recipient-code validation, and distinguishes a conclusive provider 404 from an unreachable provider, provider/API error and data mismatch. The payout worker only submits a new transfer after the shared verifier returns `not_found`; the read-only reconciler never submits transfers.

A deterministic mock-fetch regression covers verified responses across provider statuses, wrong reference, amount, unsafe amount, currency, recipient, 404, provider errors, malformed JSON, network failure and invalid input. It is included in `test:platform-integrity`. Exact-HEAD Campus Plug CI passed on `7cd9789d22c2932b6f2d589487aae639d9630755`; Browser E2E, Production Validation and Supabase deployment were still running at the time of this record. A read-only production database snapshot on 2026-12-28 returned 0 payout attempts, 0 active payout attempts, 0 successful payout attempts, 0 active verified recipients and 0 eligible released Paystack transactions. No payout flag values were changed and no provider transfer was requested.

# Repository Status & Implementation Ledger

> **Purpose:** One maintained source of truth for what exists, what has automated evidence, what has been checked against a live environment, and what remains unknown or blocked.
>
> **Rule:** "Implemented" never means "works in production". Every feature must be tracked across separate implementation, automated-verification, and live-verification dimensions.

## How to read this ledger

| Status | Meaning |
|---|---|
| **Implemented** | Relevant code, schema, workflow, or UI exists in the current repository. This is a source inspection claim, not a runtime guarantee. |
| **Partial** | Some of the capability exists, but important scope, parity, hardening, or integration remains incomplete or has not been established. |
| **Automated verified** | A named automated test or workflow passed on the exact commit recorded in the evidence section. |
| **Live verified** | A real deployed environment or user journey was exercised and the evidence is recorded. A source-level test does not qualify. |
| **Pending verification** | Code exists, but the required test or environment evidence has not been collected. |
| **Blocked** | Work cannot safely proceed until a named dependency, decision, or external action is resolved. |
| **Not started** | No meaningful implementation evidence has been identified. |

A feature can be **Implemented + Pending verification** at the same time. Do not collapse these into one green "done" status.

## Current repository snapshot

- Repository: `michaelkage/campus-plug67`
- Default branch: `main`
- Branch policy: `main` is the sole required branch; last checked branch list contained only `main`.
- Source baseline reviewed for this ledger: `0f8044857048131722ae7eca400ea65aa3355aab`
- Review date: 2026-12-27
- Deployment target: GitHub Pages (frontend); Supabase (database, Auth, Storage and Edge Functions); Render (Department API).
- This document is a snapshot, not a live dashboard. Update its evidence after every material code change and release validation.

## Paystack charge verification contract — `3297b6f5e6d288867df952b6d4fa820dc883447c`

**Implementation status: shared provider contract implemented; automated verification passed on exact HEAD `0661f74276464d3ecbe42eaec63edcf5fe37b906` (2026-12-28).** Buyer-triggered verification (`verify-payment`) and scheduled pending-payment reconciliation use the same side-effect-free `verifyPaystackCharge` helper. It validates provider success, exact integer amount, exact transaction reference and NGN currency; it distinguishes unreachable/provider-error, non-successful and mismatched responses so the buyer path does not mark a transaction paid and reconciliation can defer, cancel a confirmed failed/abandoned charge, or route a mismatch to manual review.

The deterministic Node regression covers verified success, pending and failed statuses, amount/reference/currency mismatch, unsafe amount, provider HTTP/API errors, malformed JSON, network failure and invalid input. It is included in `test:platform-integrity`. The exact-HEAD Production Validation run also compiled the Edge Functions successfully.

| Exact-HEAD evidence | Run | Result |
|---|---:|---|
| Production Validation | [52271090032](https://github.com/michaelkage/campus-plug67/actions/runs/52271090032) | **Passed** — Supabase clean migrations, database behavior tests, Edge Function compilation, frontend validation and production path smoke. |
| Campus Plug CI | [52271089860](https://github.com/michaelkage/campus-plug67/actions/runs/52271089860) | **Passed** — typecheck, security/platform-integrity regressions, unit tests and production build. |
| Browser E2E | [52271090024](https://github.com/michaelkage/campus-plug67/actions/runs/52271090024) | **Passed** — disposable Supabase, escrow lifecycle integration and browser journey. |
| GitHub Pages deployment | [52271089956](https://github.com/michaelkage/campus-plug67/actions/runs/52271089956) | **Passed**. |
| njsscan | [52271089962](https://github.com/michaelkage/campus-plug67/actions/runs/52271089962) | **Passed**. |
| AI Environment Runner | [52271089886](https://github.com/michaelkage/campus-plug67/actions/runs/52271089886) | **Passed**. |

| Evidence dimension | Status |
|---|---|
| Source implementation | **Implemented** — shared provider contract used by buyer verification and scheduled reconciliation. |
| Automated verification | **Passed** — exact-HEAD CI, Edge Function compilation and browser/database workflows above. |
| Live provider verification | **Not performed** — test-mode merchant credentials and an isolated authorised test transaction are still required. |
| Seller bank payout | **Blocked pending safe provider test-mode verification** — payout opt-in gates remain unchanged; no real funds moved. |

The two deployed Supabase Edge Functions were also inspected read-only on 2026-12-28. `verify-payment` is ACTIVE at version 221 (updated 10:01:46 UTC) and `reconcile-pending-payments` is ACTIVE at version 213 (updated 10:01:30 UTC). Both deployed bundles include `functions/_shared/paystack-provider.js`; its deployed contents exactly match the GitHub `main` source. This establishes deployment of the shared verification code, not a successful live provider transaction.

No live Paystack API request, buyer charge, webhook delivery or transfer was performed by this implementation.

## Supabase test-runtime stabilization and escrow/browser verification — `0f8044857048131722ae7eca400ea65aa3355aab`

**Current exact-HEAD automated gate: green (2026-12-28).** The Supabase CLI was pinned explicitly to `3.8.0` in the local E2E and Production Validation workflows. A tracked `supabase/.temp/postgres-version` override was also found pinning the disposable test database to `17.6.1.111`; it is now updated to `17.12.0.012`. The CI log confirms the runner pulled and started `ghcr.io/supabase/postgres:17.12.0.012`.

The escrow integration cleanup was adjusted to respect the append-only accounting model: test-owned `plug_credit_ledger` and `financial_ledger` rows are not deleted to force temporary Auth-user removal. The test keeps its two disposable Auth owners and their accounting history until the disposable local Supabase stack is torn down. Production foreign-key and ledger-integrity constraints were not weakened.

| Check on exact HEAD | Run | Result |
|---|---:|---|
| Browser E2E | [52173794701](https://github.com/michaelkage/campus-plug67/actions/runs/52173794701) | **Passed** — current pinned Postgres image, local migrations, escrow lifecycle integration, isolated Auth account creation and all five Playwright tests. |
| Production Validation | [52173794661](https://github.com/michaelkage/campus-plug67/actions/runs/52173794661) | **Passed** — all four jobs: secret-pattern scan, live production path smoke, frontend validation, and Supabase validation including Edge Function compilation and local DB tests. |
| Campus Plug CI | [52173794712](https://github.com/michaelkage/campus-plug67/actions/runs/52173794712) | **Passed** — typecheck, security regressions and production build. |
| GitHub Pages deployment | [52173794731](https://github.com/michaelkage/campus-plug67/actions/runs/52173794731) | **Passed** — deployment and post-deploy smoke. |
| njsscan | [52173794707](https://github.com/michaelkage/campus-plug67/actions/runs/52173794707) | **Passed**. |
| AI Environment Runner | [52173794702](https://github.com/michaelkage/campus-plug67/actions/runs/52173794702) | **Passed**. |
| CodeQL (Actions, JavaScript/TypeScript, Rust) | [52173793885](https://github.com/michaelkage/campus-plug67/actions/runs/52173793885) | **Passed** — all configured language analyses. |

Browser E2E log evidence: `Escrow lifecycle database integration tests passed` for Paystack and Campus Wallet paths, both claimant roles, refunds, inspection, idempotency and races; then `Preserved 2 disposable test users with append-only financial history`; then `5 passed` Playwright tests. This is local disposable-database evidence, not a live Paystack charge or bank transfer.

The branch list contains only `main`. Scheduled Operations, Payment Reconciliation, Seller Payout Reconciliation and Campus Verification Evidence Retention workflows also completed successfully on this commit; their green status confirms the scheduled automation completed, not that a payout was made. No real funds were moved.

**Release interpretation:** the automated code, browser, database, security-scan and Pages deployment gates are green on `0f80448`. Provider-backed payment settlement and bank payout remain unverified; retain the payout opt-in gates. Independently authenticated staging authorization, backup restoration, and cross-device passkey journeys also remain open.

## Browser E2E infrastructure diagnosis and verified fix — `47d1e3f879f38c5db17ecdf56ff082c79f3f797e`

The Browser E2E run [52162583100](https://github.com/michaelkage/campus-plug67/actions/runs/52162583100) failed during isolated student account creation. Auth logs identified PostgreSQL refusing connections with `SQLSTATE 57P03` (`the database system is not accepting connections`), not an email uniqueness, profile trigger, password, or user metadata defect.

Root cause in `.github/workflows/e2e.yml`: the job ran `supabase start` and then immediately ran `supabase db reset --local`. Startup had already initialized the local database and applied the migrations; the explicit second reset replayed them while Auth was running. Auth requests during that reset hit PostgreSQL's recovery/unavailable window. The escrow lifecycle integration passed immediately before account provisioning.

**Fix committed:** `47d1e3f` removes the redundant `supabase db reset --local`. Supabase CLI startup is the single initialization/migration path for the disposable stack. The real Auth account-creation step and test coverage are retained.

**Verification: passed on current `main` HEAD `7b2887860be89e39b48b4622a13cb7fd958045e4` (2026-12-27).** The exact-HEAD workflow set completed successfully:

| Check | Run | Result | What the result establishes |
|---|---:|---|---|
| Campus Plug CI | [52167384524](https://github.com/michaelkage/campus-plug67/actions/runs/52167384524) | **Passed** | Standard CI and production build. |
| Browser E2E | [52167384571](https://github.com/michaelkage/campus-plug67/actions/runs/52167384571) | **Passed** | Disposable Supabase startup/migrations, escrow lifecycle integration, isolated student account creation, production bundle build and all five Playwright tests. |
| Production Validation | [52167384513](https://github.com/michaelkage/campus-plug67/actions/runs/52167384513) | **Passed** | Frontend lint/typecheck/unit/regression/build checks, clean local database migrations and behavior tests, Edge Function compilation, live production path smoke and secret-pattern scan. |
| GitHub Pages deployment | [52167384552](https://github.com/michaelkage/campus-plug67/actions/runs/52167384552) | **Passed** | Build, publish and post-deploy smoke. |
| njsscan | [52167384539](https://github.com/michaelkage/campus-plug67/actions/runs/52167384539) | **Passed** | Static security scan completed successfully. |
| AI Environment Runner | [52167384606](https://github.com/michaelkage/campus-plug67/actions/runs/52167384606) | **Passed** | Typecheck and security validation completed successfully. |
| CodeQL (Actions, JavaScript/TypeScript, Rust) | [52167383761](https://github.com/michaelkage/campus-plug67/actions/runs/52167383761) | **Passed** | All configured analyses completed successfully. |

The Browser E2E job confirms every stage completed, including `Start disposable Supabase stack and apply migrations`, `Verify disposable buyer/seller escrow lifecycle`, `Create isolated local student account`, and `Run browser smoke and authenticated journey tests`. Production Validation's four jobs all passed, including Edge Function compilation.

**Release interpretation:** the automated release gate is green on `7b28878`; the GitHub branch list contains only `main`. These are automated checks and a production path smoke, not a real Paystack buyer charge or seller bank payout. The local escrow integration does not execute a provider charge or transfer funds. Payment-provider settlement, independently authenticated staging authorization, backup restoration and cross-device passkey journeys remain separate runtime gates.

## Live Paystack seller payout readiness audit — 2026-12-27

**Result: payout implementation is deployed, but real-money payout readiness is not established. No transfer was created and no money was moved during this audit.**

### Live read-only evidence

- Supabase project `etwsfdovcgofhqseejjo` lists the Paystack payout Edge Functions as **ACTIVE**: `manage-payout-recipient` (v82), `process-paystack-payouts` (v83), `reconcile-paystack-transfers` (v83), `resolve-paystack-payout-attention` (v84), and `paystack-webhook` (v277).
- Read-only database snapshot returned **0** seller payout transfer attempts, **0** outstanding attempts, **0** successful attempts, **0** reversed attempts, **0** active verified payout recipients, and **0** payout operator audit rows.
- A separate grouped read of all `released`/`completed` transactions returned no rows. There is no live transaction available to exercise the payout journey.
- Scheduled seller payout workflow [52166136445](https://github.com/michaelkage/campus-plug67/actions/runs/52166136445) completed its reconciliation job successfully. Its actual response was `{"success":true,"inspected":0,"results":[]}`. The payout execution job was **skipped** by the repository-level opt-in gate; therefore this run did not attempt a transfer and is not evidence of payout success.
- The payout worker independently requires `PAYSTACK_SELLER_PAYOUTS_ENABLED=true` in Supabase Edge Function secrets. The source defaults to disabled unless explicitly set. Secret values were not read or exposed, so the live Edge secret's exact value remains unverified.
- The Supabase branch listing still reports only `main`, with status `MIGRATIONS_FAILED`. The read-only SQL checks above succeeded, but this branch is not a safe isolated staging environment. No paid preview branch was created.

### Code-level safety review

The current source and SQL tests establish the following protections:

- Verified Nigerian bank-account resolution before recipient creation; only masked account metadata and Paystack recipient code are persisted.
- Payout claim requires a released/completed transaction, verified Paystack payment, NGN amount, no active dispute, and no active/processed refund; Campus Wallet transactions are excluded.
- Stable same-reference recovery for ambiguous submissions; a new reference is created only after a conclusive failure/reversal or an audited provider-404 recovery.
- Provider verification checks reference, exact kobo amount, NGN currency and immutable beneficiary snapshot before success is recorded.
- OTP/manual-attention states are not auto-resubmitted; delayed `pending`/`received` events cannot downgrade manual attention.
- Signed transfer webhooks cover success, failure and reversal. Provider reversal compensates seller earnings and the financial journal records the reversal.
- Database RPCs are restricted to `service_role`; direct authenticated/anonymous execution is denied.
- SQL lifecycle coverage includes duplicate success, amount mismatch, reversal, stale events, recipient changes, dispute blocking, idempotent claims and retry caps.

These are source and automated-test claims, not proof of a real Paystack settlement. The existing scheduled workflow's green status only confirms the HTTP reconciliation request completed.

### Remaining hard gates

1. Independent review of payout state transitions, webhook processing, manual recovery and financial journal behavior by a reviewer other than the implementer.
2. Confirm merchant Transfer eligibility and test/live environment parity with the Paystack account owner.
3. Verify Paystack webhook configuration and delivery for `transfer.success`, `transfer.failed`, and `transfer.reversed`.
4. Confirm the two payout flags separately. Keep execution disabled until approval.
5. Obtain an isolated test environment and a real, low-value Paystack test-mode seller recipient. Exercise charge → escrow → handover → release → transfer → webhook/reconciliation → journal and seller UI; also test OTP, provider timeout, duplicate webhook, failure, reversal and refund/payout race.
6. Confirm actual bank-side receipt through the authorized merchant/operator process. Paystack's `success` state is provider confirmation; the receiving bank may still take time to post funds.

**Decision:** do not enable automatic seller payout execution or claim the end-to-end bank payout is production verified. The next meaningful release test requires an approved Paystack test-mode merchant environment and a safe isolated database. No real funds should be used for the first verification.

## Historical automated release evidence — `dec9d32ef8cc9fb1f0bd0b9be65991d10060b550`

All seven push-triggered workflows completed successfully against the exact same `main` commit on 2026-12-27. The GitHub branch list contains only `main`.

| Check | Run | Result | What the result establishes |
|---|---:|---|---|
| Campus Plug CI | [52133833013](https://github.com/michaelkage/campus-plug67/actions/runs/52133833013) | **Passed** | Standard typecheck, regressions, unit tests and production build. |
| Browser E2E | [52133833145](https://github.com/michaelkage/campus-plug67/actions/runs/52133833145) | **Passed** | Disposable local Supabase startup, escrow lifecycle database integration, isolated student account provisioning, and all five Playwright tests. The browser tests cover public auth/legal routes, protected-route redirects, marketplace discovery/listing form, and authenticated student route traversal/sign-out. |
| Production Validation | [52133833127](https://github.com/michaelkage/campus-plug67/actions/runs/52133833127) | **Passed** | Local database/migration validation, Edge Function compilation, production path smoke and release checks. |
| GitHub Pages deployment | [52133833134](https://github.com/michaelkage/campus-plug67/actions/runs/52133833134) | **Passed** | Build, publish and post-deploy smoke check. |
| njsscan | [52133833096](https://github.com/michaelkage/campus-plug67/actions/runs/52133833096) | **Passed** | Static security scan completed successfully. |
| AI Environment Runner | [52133833063](https://github.com/michaelkage/campus-plug67/actions/runs/52133833063) | **Passed** | Typecheck and security validation completed successfully. |
| CodeQL (Actions, JavaScript/TypeScript, Rust) | [52133832138](https://github.com/michaelkage/campus-plug67/actions/runs/52133832138) | **Passed** | All configured analyses completed successfully. |

**Escrow integration detail:** Browser E2E ran `npm run test:escrow-lifecycle-integration` on this exact commit. The output explicitly reports passing coverage for Paystack and Campus Wallet database lifecycle paths, both claimant roles, refunds, inspection, idempotency and race conditions. This exercises local disposable Supabase database behavior; it does **not** execute a real Paystack charge or transfer money to a bank account.

**Browser detail:** the isolated local student account was provisioned successfully and Playwright reported `5 passed`. This resolves the prior CI-only Auth provisioning failure for this run; the extra diagnostic capture step did not need to run.

**Release interpretation:** The automated release gate is green on `dec9d32`, and GitHub `main` is the sole repository branch. Production Validation's live path smoke is not a two-user staging authorization exercise. No live/test-mode Paystack buyer charge, seller bank payout, backup restore drill, or cross-device passkey journey is established by these results.

## Live security-advisor review — 2026-12-27

The current Supabase advisor completed all three check categories. Findings were inspected against the live catalog rather than treated as automatic migration instructions. After both trigger-function revocations, the advisor no longer lists either function; the anonymous SECURITY DEFINER warning count fell from four to three and the authenticated warning count from 58 to 56.

- **Payout trigger exposure (actionable):** `public.credit_seller_earnings_after_external_payout()` is a `SECURITY DEFINER` trigger function, but its default ACL allowed `PUBLIC` execution. The source migration `20261227134459_restrict_trigger_only_payout_function.sql` was applied live (hosted version `20261227134459`). Live catalog checks confirm `anon` and `authenticated` cannot execute it, the ACL is owner-only (`postgres`), and its transaction trigger remains enabled.
- A second trigger-only SECURITY DEFINER function, `public.guard_listing_lifecycle()`, was found with an unnecessary `authenticated` and `service_role` grant. Migration `20261227134749_restrict_listing_guard_trigger_function.sql` removes all API-role execution. Live checks confirm `anon`, `authenticated`, and `service_role` all have `EXECUTE=false`, its listing trigger remains enabled, and only `postgres` retains execution.
- The matching pgTAP coverage checks both trigger functions and their enabled triggers. Static regression coverage is committed. The automated verification cycle for source baseline `dc13eb69f78437ab3b79b7ba92fff1360fb74cb5` completed successfully; exact run evidence is recorded below.
- **Public profile view (intentional design, re-reviewed):** `public.public_profiles` is a security-barrier view over a deliberately narrow public-safe profile projection. Changing it to invoker semantics would remove the intended public lookup behavior; keep this as a documented, reviewed advisor finding rather than blindly changing it.
- **PostGIS reference table:** `public.spatial_ref_sys` is a PostGIS reference table with SELECT but no INSERT for anon; this is reference metadata, not user data. No blanket RLS change was applied.
- **Password protection:** Supabase reports leaked-password protection disabled. This is a dashboard Auth setting and cannot be safely enabled through the database migration; it remains an operational security follow-up.
- **Performance warnings:** the advisor reports RLS init-plan and multiple-permissive-policy warnings. These require per-policy review and should not be mass-rewritten without checking policy semantics.
- **Staging availability:** the only Supabase branch returned is `main`, marked `MIGRATIONS_FAILED`; it is not a safe staging target. No new paid branch was created. The sole Supabase branch is marked `MIGRATIONS_FAILED`; the GitHub repository itself still has only the `main` branch.

## Historical browser E2E follow-up — `d81541e159f1c48260c1396ebd2e0b5961245e6a`

The current HEAD is a test-only change on `main`. The previous HEAD `0e128462df7ea101044d44eec8451843255cca89` completed six of seven workflows successfully. Browser E2E run [52128148982](https://github.com/michaelkage/campus-plug67/actions/runs/52128148982) failed one marketplace journey test at a redundant `main h1` assertion immediately after navigating to `/department`; four other Playwright tests passed, including the authenticated route traversal that visits `/department` and confirms it does not render a 404 or application-error screen. The failing assertion was not validating marketplace behavior and assumed an immediate heading on a separately loaded department workspace. It has been removed from the marketplace journey; the dedicated authenticated route traversal remains.

- Test-only fix commit: `d81541e159f1c48260c1396ebd2e0b5961245e6a`.
- No application runtime code, financial logic, schema, or production configuration changed in this fix.
- Re-run all required workflows on the exact current HEAD before treating the browser gate as green. The result for this new HEAD is pending until the workflows finish.

## Historical automated release evidence — repository HEAD `652c85f5ed72d924a10eaaba03d06eb64ce8731f`

The repository HEAD is a documentation-only update over source baseline `dc13eb69f78437ab3b79b7ba92fff1360fb74cb5`. All seven workflows below completed successfully against the exact current HEAD on 2026-12-27. The GitHub branch list contains only `main`.

| Check | Run | Result | What the result establishes |
|---|---:|---|---|
| Campus Plug CI | [52121882273](https://github.com/michaelkage/campus-plug67/actions/runs/52121882273) | **Passed** | Typecheck, security/platform-integrity regressions, unit tests and production build. |
| Browser E2E | [52121882279](https://github.com/michaelkage/campus-plug67/actions/runs/52121882279) | **Passed** | Disposable local Supabase setup and Playwright browser smoke/authenticated journey. This is not a live buyer-to-seller payment. |
| Production Validation | [52121882236](https://github.com/michaelkage/campus-plug67/actions/runs/52121882236) | **Passed** | Frontend checks, clean local Supabase migration/database tests, Edge Function compilation, live production path smoke and secret-pattern scan. |
| GitHub Pages deployment | [52121882267](https://github.com/michaelkage/campus-plug67/actions/runs/52121882267) | **Passed** | Build, publish and post-deploy smoke check. |
| njsscan | [52121882229](https://github.com/michaelkage/campus-plug67/actions/runs/52121882229) | **Passed** | Static security scan completed successfully. |
| AI Environment Runner | [52121882215](https://github.com/michaelkage/campus-plug67/actions/runs/52121882215) | **Passed** | Typecheck and security validation completed successfully. |
| CodeQL (Actions, JavaScript/TypeScript, Rust) | [52121881224](https://github.com/michaelkage/campus-plug67/actions/runs/52121881224) | **Passed** | All three analyses completed successfully. |

**Release interpretation:** All automated checks are green on current repository HEAD. The code tested is unchanged from `dc13eb69`; `652c85f` only refreshes repository documentation. The local browser journey used disposable test identities. The live production smoke is a health/path check, not a real Paystack-funded marketplace deal or bank payout. Runtime-only payment-provider, seller payout, independently authenticated staging and recovery gates remain open.

## Historical release evidence — source baseline `2174c7f`

All six push-triggered workflows below completed successfully for the exact same `main` commit: `2174c7f2735c4817bbc5c78dcfa7fd8b51e79325`.

| Check | Run | Result | What the result establishes |
|---|---:|---|---|
| Campus Plug CI | [52109470052](https://github.com/michaelkage/campus-plug67/actions/runs/52109470052) | **Passed** | Typecheck, security regression, platform-integrity regression, unit tests and production build. |
| Browser E2E | [52109470085](https://github.com/michaelkage/campus-plug67/actions/runs/52109470085) | **Passed** | Disposable Supabase setup, isolated student account creation, browser smoke and authenticated journey. |
| Production Validation | [52109470047](https://github.com/michaelkage/campus-plug67/actions/runs/52109470047) | **Passed** | Lint, typecheck, unit and security regressions, clean local Supabase reset, database behavior tests, Edge Function compilation, live production smoke and Gitleaks. |
| GitHub Pages deployment | [52109470450](https://github.com/michaelkage/campus-plug67/actions/runs/52109470450) | **Passed** | Build and publish jobs completed successfully. |
| njsscan | [52109470127](https://github.com/michaelkage/campus-plug67/actions/runs/52109470127) | **Passed** | Workflow completed successfully. |
| AI Environment Runner | [52109470008](https://github.com/michaelkage/campus-plug67/actions/runs/52109470008) | **Passed** | Workflow completed successfully. |

**Database-test confirmation:** The Production Validation Supabase job ran `supabase test db --local` after a clean migration reset. The committed `supabase/tests/direct_chat_media_delete.test.sql` and `supabase/tests/two_user_financial_ledger_rls.test.sql` are part of that database behavior suite. The run's database behavior step passed. This is local disposable-database evidence, not a live staging two-session test.

**Release interpretation:** The six workflow results close the automated release gate for `2174c7f`. They do not close independently authenticated staging authorization, passkey cross-device, payment-provider, backup-restore, or other runtime-only gates.

## Historical release evidence — source baseline `fccb368`

All runs below targeted the same exact `main` commit: `fccb368be1ab2265c9f6984db725931c1d7c7d08`.

| Check | Run | Result | What the result establishes |
|---|---:|---|---|
| Campus Plug CI | [52103725091](https://github.com/michaelkage/campus-plug67/actions/runs/52103725091) | **Passed** | Typecheck, security regression, platform-integrity regression, unit tests and production build. |
| Browser E2E | [52103725122](https://github.com/michaelkage/campus-plug67/actions/runs/52103725122) | **Passed** | Disposable local Supabase setup, browser smoke tests and authenticated student journey. |
| Production Validation | [52103725234](https://github.com/michaelkage/campus-plug67/actions/runs/52103725234) | **Passed** | Frontend validation, clean local migration reset, database behavior tests, Edge Function compilation, live production smoke and Gitleaks all passed. |
| GitHub Pages deployment | [52103725079](https://github.com/michaelkage/campus-plug67/actions/runs/52103725079) | **Passed** | Build and publish jobs completed successfully for this commit. |
| njsscan | [52103725141](https://github.com/michaelkage/campus-plug67/actions/runs/52103725141) | **Passed** | Workflow completed successfully. |
| AI Environment Runner | [52103725232](https://github.com/michaelkage/campus-plug67/actions/runs/52103725232) | **Passed** | Typecheck and security validation job completed successfully. |

**Release interpretation:** All six listed automated workflows passed on the exact same `fccb368` commit. This closes that commit's automated release gate; it does not close the separately listed runtime-only release gates. This is historical evidence; the newer `2174c7f` cycle above is the current automated release baseline.

### Runtime-only release gates

These are deliberately not inferred from a green CI run:

- [ ] Independently authenticated two-user authorization journey against staging.
- [ ] Confirm required GitHub/Supabase secrets exist, are current and least-privileged; record presence/scope only, never values.
- [ ] Complete and review an isolated Supabase backup restoration drill, including Auth and Storage.
- [ ] Verify deployed Edge Function health and required runtime configuration.
- [ ] Verify scheduled maintenance invocation in its intended environment.
- [ ] Verify Paystack payment/refund/payout paths with approved test-mode or staging accounts and idempotent reconciliation.
- [ ] Record the environment, exact commit, operator/reviewer, timestamps and sanitized evidence for each live check.

See [Phase 18 Production Readiness](phase/PHASE_18_PRODUCTION_READINESS.md) and [Backup Restore Drill](phase/BACKUP_RESTORE_DRILL.md).

## Live database patch evidence — 2026-12-27

- Applied migration `20261227123442_direct_chat_media_delete_guard` to Supabase project `etwsfdovcgofhqseejjo`; migration history confirms version `20261227123442`.
- Live privilege inspection confirmed `authenticated` has **no table-wide UPDATE** on `public.messages`; only the required `read`, `content` and media metadata columns are updateable. `deleted_at` remains non-updateable directly, and `messages_guard_immutable` is enabled.
- A rollback-only SQL exercise using temporary test identities passed: sender edit synchronized legacy `body`; expired deletion was rejected; in-window soft deletion replaced the body/content and cleared all attachment metadata; attempts to restore media on a deleted message and receiver edits were rejected. The transaction was rolled back; no real messages or accounts were changed.
- `supabase/tests/direct_chat_media_delete.test.sql` contains the durable 12-assertion pgTAP version; the production project does not expose pgTAP, so that exact file remains for the local CI database test rather than being represented as a production pgTAP run.
- The extended `scripts/chat-message-actions-regression.mjs` checks the UI, SQL guard, grants and pgTAP test source. Its next CI result is pending.

## Marketplace deal closeout audit — 2026-12-27

**Verdict: the application has the main deal lifecycle implemented, but a complete real-money buyer-to-seller closeout is not yet live-verified. Do not describe all deals as end-to-end operational.**

- **Listing and purchase:** listing creation/detail and purchase initiation exist. Paystack checkout creates a pending transaction; the server verifies the provider transaction before locking escrow and reserving the listing. Campus Wallet funding and low-value wallet purchases are implemented.
- **Escrow and handover:** transaction UI, server-authoritative escrow transitions, Safe Swap check-in/QR handoff, inspection/dispute windows, cancellation/refund handling and listing sold-state transitions exist. Static regressions and local database tests cover important invariants.
- **Campus Wallet settlement:** eligible micro-purchases (up to ₦10,000 per the wallet UI) use internal wallet escrow; the seller's proceeds are credited to PlugCredit after an authorised release. This is not a bank transfer.
- **Paystack seller bank payout:** this is a separate stage after escrow resolution. Seller bank-account onboarding is gated by `PAYSTACK_SELLER_PAYOUT_ONBOARDING_ENABLED`. Transfer execution requires **both** GitHub Actions variable `ENABLE_AUTOMATIC_SELLER_PAYOUTS=true` and Supabase Edge secret `PAYSTACK_SELLER_PAYOUTS_ENABLED=true`. The worker intentionally skips transfers when its Edge secret is not true. The scheduled workflow runs every ten minutes but its payout job is skipped unless the repository variable is true. Current production values for these gates have not been verified in this audit.
- **Payout status is distinct from transaction status:** `released` means escrow resolution was recorded; it does not prove the seller's bank received money. The UI correctly distinguishes pending, needs-attention, processing, failed and provider-confirmed paid states.
- **Evidence boundary:** the normal CI runs the Paystack payout static regression and local Supabase behavior tests; browser E2E and production smoke passed on the current HEAD. The `test:escrow-lifecycle-integration` script is now invoked by Browser E2E and passed on `dec9d32` (run [52133833145](https://github.com/michaelkage/campus-plug67/actions/runs/52133833145)). This proves local disposable-database lifecycle behavior, not a provider-backed charge or bank transfer. No approved live/test-mode Paystack buyer charge → escrow → handoff → seller bank transfer → provider reconciliation was recorded.

**Closeout gate still required:** verify onboarding and both payout execution flags in the intended environment; run an isolated Paystack test-mode deal with two authorised test users; verify webhook and scheduled reconciliation; confirm the final provider transfer status and matching financial journal entries; test cancellation/refund and failed/ambiguous payout recovery. Never use real customer funds for this validation.

## Implementation ledger

The roadmap below records source-level evidence found in the repository. It does not imply every sub-feature is complete or has passed a live test.

| # | Area | Implementation status | Automated evidence | Live evidence / remaining work |
|---:|---|---|---|---|
| 1 | Unified application architecture | **Partial** — React/TypeScript frontend, Supabase data/services, Edge Functions, Rust crates and Department API exist. Shared query, transaction and domain utilities exist; a complete cross-layer contract standard has not been demonstrated. | Typecheck/build and platform-integrity checks passed on `8d0a059`. | Audit API contracts, error semantics, validation and ownership boundaries across every domain. |
| 2 | Identity and authentication | **Implemented, with environment caveats** — Auth pages/context, matric sign-in, passkey flows, session handoff and separate Department Plug login exist. Passkey origin availability now matches the exact configured production origin and local `http://localhost:5173` origin; unconfigured loopback hosts and ports are rejected. | Passkey and department identity regression scripts exist; the exact-origin regression is committed and awaits the current CI cycle. Earlier baseline CI and E2E passed. | Verify WebAuthn relying-party/origin configuration, recovery, cross-device passkey journeys and production session behavior. Department Plug accounts remain separate unless an account owner opts in; do not link test accounts. |
| 3 | Campus membership and trust verification | **Implemented, verification incomplete** — verification review/evidence flows, retention, trust events and listing trust checks have source and regression coverage. | Verification, evidence-retention and trust-integrity regression scripts exist; baseline CI passed. | Live reviewer/submitter journey, storage policy and institution-specific configuration require environment evidence. |
| 4 | Design system and interaction framework | **Implemented, UX audit ongoing** — responsive shell, theme system, motion/reduced-motion, navigation, accessibility and error boundaries exist. | Design/accessibility regression exists; baseline CI and browser E2E passed. | Recheck actual mobile/desktop interaction, keyboard behavior, contrast and page-level visual consistency after UI changes. |
| 5 | Marketplace and listing experience | **Implemented, breadth needs verification** — listing creation/discovery/detail, SKU matching, demand broadcasts, seller inventory and location evidence modules exist. | Marketplace journey, purchase, inventory and location regressions exist; baseline CI passed. | Verify the full buyer/seller journey with non-production accounts, image storage and real-time inventory behavior. |
| 6 | Listing integrity and trust engine | **Implemented, ongoing tuning** — image verification, trust/reputation events, listing guards and metadata scoring exist. | Listing trust-scan and trust/reputation regression scripts exist; baseline CI passed. | False-positive/abuse handling and moderation outcomes need live operational evidence. |
| 7 | Transactions and financial ledger | **Implemented, high-risk live gate open** — transaction state machine, wallet, escrow, ledger/journal, idempotency and server-authoritative mutations exist. | Multiple ledger, transaction-state, idempotency and two-user RLS tests exist; baseline CI and local DB tests passed. | Independently authenticated staging isolation and reconciliation are still required. Never infer financial correctness from UI success. |
| 8 | Payment and settlement | **Implemented, provider verification incomplete** — Paystack funding, webhook, escrow release, refunds, transfers and payout reconciliation functions exist. | Escrow/refund lifecycle database integration passed on `dec9d32`; payment and payout regressions plus Production Validation passed on the same commit. | Provider test-mode charge, webhook delivery, seller bank transfer, settlement reconciliation and operational recovery must be recorded separately. |
| 9 | Rentals, gigs and service booking | **Implemented, journey coverage partial** — rental, gig, service booking and dispute surfaces exist. | Gear-rental and service-booking lifecycle regression scripts exist. | Verify end-to-end booking, cancellation, completion, refund and dispute journeys with isolated accounts. |
| 10 | Communication | **Implemented, targeted hardening applied** — direct chat and academic groups support membership/participant-scoped RLS, media, read receipts, reactions, edit/delete/forward; direct-media delete permissions and trigger rules were tightened in migration `20261227123442_direct_chat_media_delete_guard.sql`. | Direct-chat media deletion pgTAP and message-action regression passed in Production Validation on `2174c7f`; all seven workflows including Browser E2E passed on `dec9d32`. | Production schema privilege check and rollback-only authenticated SQL exercise passed on 2026-12-27. Dedicated live multi-user chat parity remains open. |
| 11 | Academic intelligence and timetable | **Implemented, approval-first workflow** — message parser, grouped WhatsApp intake, conflict warnings, possible-session-update detection and atomic batch publishing exist. | Parser tests and academic timetable regression exist; baseline CI passed. | Validate with authorised admin publishing and real incoming announcements. No parsed announcement should publish without explicit approval. |
| 12 | Campus community and student engagement | **Partial** — Campus Hub, study pools, lost-and-found, gigs and community surfaces exist. | Student-workspace and study-pool related source checks exist. | Feature-by-feature accessibility, moderation, discovery and live user journeys remain to be assessed. |
| 13 | Notifications and activity | **Implemented, delivery channels vary** — in-app notifications, deduplication, unread counts, reminders and notification navigation exist. | Notification delivery and academic reminder regression scripts exist. | Verify each configured delivery channel independently; do not imply email, SMS or push delivery unless deployed and tested. |
| 14 | Offline-first and cross-device continuity | **Partial** — PWA caching, account-scoped IndexedDB queue, offline handoff receipt replay and transaction recovery safeguards exist. | Offline handoff and sync regression scripts exist; account-isolated sync tests passed in baseline CI. | Cross-device conflict resolution and recovery need dedicated journeys. Financial mutations remain online/server-authoritative and are not replayed by the offline queue. |
| 15 | Administration, moderation and operations | **Implemented, authorization audit open** — admin console, financial operations, payout operations, verification review and dispute handling exist. | Admin financial/payout, operator audit and verification regression scripts exist. | Verify role separation with independently authenticated admin and student accounts in staging. |
| 17 | Campus Opportunities | **49 national opportunities published; editorial-source curation ongoing** — student submissions, national audience, editorial official-source records, source notes and expired-application suppression. | Editorial regression is wired into `test:platform-integrity`; exact-HEAD workflow run for `8246148` pending. | Production contains three published official-source listings. RLS and national audience migration are live; editorial source migration is applied and records read back. Latest exact-HEAD CI, E2E, validation and Pages results still pending. |
| 16 | Observability, performance and resilience | **Partial** — platform telemetry, system events, audit logs, maintenance workflows, reconciliation and rate limits exist. | Production-readiness, security and platform-integrity checks exist; baseline production workflow was still compiling Edge Functions. | Complete backup restore, live monitoring/alert review, scheduled-job verification, load/performance checks and incident recovery evidence. |

## Current focused work queue

Priority order; update this list as items are completed:

1. **Campus Opportunities:** verify the new migration and UI on the exact commit; exercise student submission, submitter-only pending visibility, admin review and university-scoped published visibility. Populate only from trusted official sources.
2. **Payments and seller closeout:** arrange an approved Paystack test-mode buyer charge → escrow → handoff → seller payout → reconciliation journey; verify refund, failed-transfer and ambiguous-recovery paths. Never use real customer funds.
2. **Live security boundary:** run the two-user staging authorization journey; preserve the no-cross-account and no-forged-ledger invariants. The only Supabase branch remains unsuitable as staging (`MIGRATIONS_FAILED`).
3. **Recovery evidence:** perform an isolated backup restore drill; never restore over production.
4. **Authentication:** verify passkey registration, same-device login, cross-device login and account recovery against the production domain configuration.
5. **Communication parity:** automated chat/database regression is green; verify direct and academic group edit/delete/forward/reply/reaction/typing/read/unread behaviors in a live multi-user journey.
6. **UX:** perform a targeted page-level interaction/accessibility pass and record concrete defects before changing UI.

## Change-control rules for this ledger

For every meaningful implementation change:

1. Update the relevant row in this ledger in the same commit as the code or immediately after it.
2. Record the exact file, migration, RPC, Edge Function, or workflow that provides the implementation evidence.
3. Record the exact automated command/workflow and commit SHA that passed. A test existing in the repo is not a test passing.
4. Keep **live verified** separate from automated tests. Record environment, account class (never passwords or personal data), date and sanitized result.
5. If a test fails, mark the area **Blocked** or **Pending verification** and link the failing run. Do not hide it behind an overall green status.
6. If a feature is removed or replaced, update both this ledger and the README feature matrix.
7. Never put secrets, tokens, private student data, payment details or real credentials in this document.
8. Keep the ledger concise and factual; do not claim all roadmap milestones are complete merely because a route, component or migration exists.

## Related project records

- [Production readiness gate](phase/PHASE_18_PRODUCTION_READINESS.md)
- [Phases 2–17 implementation notes](phase/PHASE_2_17_IMPLEMENTATION.md)
- [Architecture overview](../README.md#architecture)
- [Security inventory](../supabase-security-inventory.md)
- [Recovery plan](phase/RECOVERY_PLAN.md)

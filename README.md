# Campus Plug — Sovereign Ecosystem v6.8.0 (CP-67 MATRIX)

> The definitive full-stack student marketplace for Nigerian universities.
> React 18 · Vite · Tailwind CSS · Supabase (Full Suite) · Paystack · Framer Motion

---

## Feature Matrix

| Layer | Feature | Implementation |
|---|---|---|
| **Security** | Canonical university identity | Directory-backed institution selection; database triggers normalize known aliases and reject unknown labels across university-scoped tables |
| **Security** | Payout trigger isolation | SECURITY DEFINER payout and listing trigger functions are restricted to the database owner and are not exposed as RPCs to app or worker roles |
| **Security** | EDU email domain gating | `allowed_domains` table + explicit institution configuration |
| **Security** | Hardware fingerprinting | FingerprintJS → `user_security` table |
| **Security** | Biometric passkey login | WebAuthn API + `@simplewebauthn/browser` |
| **Security** | EXIF forensics | `exifr` + GPS bounding box check + canvas strip |
| **Marketplace** | P2P listings + CRUD | `listings` table with images array |
| **Marketplace** | Predefined SKU Catalog | `global_sku_catalog` + `pg_trgm` fuzzy matching |
| **Marketplace** | "The Beacon" Demand Gen | `buyer_broadcast_demands` + active seller alerts |
| **Payments** | 7-State Escrow Engine | `escrow_transactions` tracking state logic |
| **Payments** | QR handshake release | `qr_secret` UUID → Edge Function auth |
| **Payments** | Auto-release cron | 48h countdown → `pg_cron` & Edge Function |
| **Social** | Study Pools | Atomic `UPDATE ... WHERE current_count < max_capacity` |
| **Social** | Gig marketplace | `gigs` table + real-time pulsing dots |
| **Career** | Campus Opportunities | University-scoped scholarships, fellowships, internships, jobs, competitions, events, conferences and workshops; student submissions stay private pending review by the private platform-admin registry |
| **Academic** | Class timetable | University-scoped class sessions with confirmed/provisional status, venue, attendance requirements, online class links, Google Drive and materials links |
| **Academic** | Class update ingestion | Admin-only editor, private source-message evidence, change notifications and GitHub Actions publishing workflow |
| **Academic** | Scheduled class reminders | University-scoped in-app reminders 30 minutes before class and 1 hour before attendance-required sessions, with idempotent delivery and student opt-out |
| **Academic** | Class Alert Hub | `class_alerts` & Note Marketplace integration |
| **Career** | PlugScore | Dynamic 500–1000, idempotent server-side event worker, +50 sale, +10 verified metadata, -100 dispute |
| **Career** | Daily login streaks | UTC-day idempotency, authenticated-shell activity tracking, streak freezes, milestone PlugScore bonuses and departmental score aggregation |
| **Career** | Verified Resume PDF | `jsPDF` with live QR code → `/verify/:id` public route |
| **Passkeys** | Registration & Auth | Challenge → biometric → signature verify → session token |
| **UI/UX** | Page transitions and micro-interactions | Framer Motion route, card, menu and navigation motion with reduced-motion support |
| **UI/UX** | Motion and visual system | Theme-aware animated campus grid, tactile hover/press states, animated loading surfaces and focus glow |
| **UI/UX** | Mobile navigation | Safe-area-aware bottom bar, keyboard-trapped More sheet, Escape handling and route-aware dismissal |
| **UI/UX** | Display themes | Material Light, Material Dark and AMOLED, with profile-synced preferences |
| **Accessibility** | Motion preferences | System reduced-motion plus the synced in-app preference controls CSS and Framer Motion |
| **UI/UX** | Real-time activity feed | Supabase Realtime subscription, prepend-on-insert |
| **Perf** | Edge AI Proxy | Semantic chat interceptor via `@google/genai` |
| **PWA** | Offline support | Workbox network-first for API, cache-first for images |

### Campus Opportunities

The authenticated `/opportunities` page provides university-scoped discovery for scholarships,
fellowships, internships, jobs, graduate programmes, grants, competitions, events, conferences,
workshops and volunteering. Event listings store start/end times, faculty and department labels separately from application deadlines. Students can submit opportunities with eligibility, deadlines,
official application links and source links. Expired listings remain labelled but no longer show
an active application action.

Every community submission starts as `pending_review` and remains visible only to its submitter
and platform admins until a reviewer checks the source and publishes it. Admin status is checked
through the server-side `public.is_platform_admin()` RPC, backed by the private
`private.platform_admins` registry. The registry has no authenticated-client table grants;
only the trusted service role can provision or revoke membership. Privileged Edge Functions use a separate service-role-only lookup against the same registry. Database-side checks also retain a backend-only `service_role` path for trusted server operations; ordinary authenticated users must be active registry members. Academic timetable RLS and write RPCs use the same registry-backed check. The UI never treats editable
profile metadata or a client-side role label as authority. Admin membership is provisioned only
through a trusted Supabase operator workflow after confirming the intended Auth user ID.

Published campus submissions are visible only to authenticated students at the matching
university. Platform admins can also submit source-backed national opportunities for review;
editorial listings use `submitted_by IS NULL` and carry official source and verification notes.

### Profile-based eligibility screening

Campus Opportunities now compares a student's saved profile with each listing's structured
`eligibility_criteria`. The matcher returns **Eligible**, **Not eligible**, or **More information
needed**. A known mismatch blocks the application link; missing profile data never counts as a
failure, and an unconfigured listing never unlocks an application link. The matcher supports
nationality, residence country, university, faculty, department, course, level, study stage,
age, CGPA (including grading-scale conversion), graduation year, NYSC status and enrollment
status. Requirements needing documents or an alternate application route are recorded in
`manual_review` as visible follow-up checks. Organiser-confirmed public events can be explicitly
marked `open_access`; this is distinct from missing criteria and cannot be combined with profile
restrictions. Neither mode replaces organiser/provider document verification; profile-matchable
requirements determine whether restricted application links unlock.

Students manage optional matching details in `student_eligibility_profiles`. The table has
row-level security and grants each authenticated student access only to their own record;
platform admins do not receive direct access to these private details. The fields are
student-entered and are **not independently credential-verified**. Existing university,
department, course and level values are read from the student's Campus Plug profile. Organisers
remain responsible for final document checks.

Application and original-source URLs are not selectable from the student-facing opportunities table. Clicking either link calls a security-definer RPC that rechecks the signed-in user's university scope, published status, Lagos-date expiry, event end time and every structured profile requirement before returning the URL. Admin review links use a separate registry-checked RPC; submitters can retrieve links only for their own pending submissions. This is a server-side gate, not just a disabled browser button.

Platform admins can configure supported criteria in the opportunity card editor. New listings
cannot transition from pending to published until structured criteria are saved. Existing
published listings without criteria show **More information needed** and keep application links
locked until an admin configures them. Public events with no published profile restrictions can
be marked open-access by an admin, with registration/capacity caveats retained as manual checks.
This is intentionally fail-closed rather than guessing eligibility from free-text descriptions.

The production feed currently contains **54 published listings** and one pending review. Profile-based screening criteria are configured on 48 listings; six stay application-locked because their published rules are incomplete, role-specific or depend on sensitive criteria Campus Plug does not collect. Limeswood's 2027 graduate programme is also locked because its official page does not identify the five eligible universities or define a numeric 2:1 grading threshold. One public event is explicitly marked open-access, with no profile restrictions published by its organiser.
Recent official-source additions include OTL Downstream Innovation Challenge 2027, CIE Global Student Challenge 2027, the Federal Student Venture Capital Grant (S-VCG), Africoders AI Build Challenge, On the Edge 2027, Babcock Tech Week 2027 and PAADC 9.0 and Limeswood Management Graduate Trainee Programme 2027.

---

## Offline queue account isolation

The durable IndexedDB outbox serializes synchronization independently for each authenticated account. A sign-in/account switch can therefore start its own queue pass without inheriting another account's in-flight promise. Every queue read remains owner-scoped, and the dispatcher continues to replay only the explicitly approved, idempotent offline handoff confirmation; wallet, payment, escrow, payout, chat-send and other irreversible operations are never replayed from the offline queue.

## Campus Wallet funding and Paystack test mode

Campus Wallet top-ups use a server-created funding intent, Paystack checkout, server-side
transaction verification, and an atomic ledger credit. The Paystack public key and
server-side `PAYSTACK_SECRET_KEY` must belong to the same environment (both test or both
live). Test mode uses simulated payments; a personal bank account is not required for
development. A real bank settlement is only relevant to live transfers.

The wallet endpoints fail closed when the secret is a test key unless the
server-side `PAYSTACK_WALLET_TEST_MODE_ENABLED=true` flag is explicitly set. Keep that
flag unset on production. Set it only in an isolated staging Supabase project. Both
funding-intent creation and wallet credit enforce the guard server-side.

**Environment warning:** the current GitHub Pages workflow builds the public site with a
Paystack test public key while it points at the production Supabase project. A successful
test checkout can therefore create a test-funded balance in the production Campus Wallet
ledger. Do not use the public site's top-up button for further test deposits until a
separate staging Supabase project is connected. The test key does not make production
database writes isolated.

The service-side credit RPC stores the UUID of the funding intent in
`plug_credit_ledger.reference_id`; the Paystack reference remains text in
`wallet_funding_intents.reference`. The corrective migration
`20261229150000_fix_wallet_funding_ledger_reference.sql` was applied to production on
2026-12-29. The deployed `fund-wallet` Edge Function matches `main`. This repairs the
UUID mapping but does not replace an isolated provider-backed checkout test.

---

## Architecture

```text
campus-plug/
├── src/
│   ├── App.tsx                          # Core Router, AnimatePresence
│   ├── index.css                        # Tailwind + custom CSS
│   ├── main.tsx                         # React DOM entry
│   ├── lib/
│   │   ├── supabase.ts                  # Client, edge wrappers, formatting
│   │   ├── security.ts                  # Device hash, EXIF analysis
│   │   ├── gpsSpoof.ts                  # GPS spoof telemetry
│   │   ├── passkeys.ts                  # WebAuthn workflows
│   │   └── ai.ts                        # Gemini Proxy interface
│   ├── components/
│   │   ├── marketplace/                 # MultiMatchSelectionGrid, etc.
│   │   ├── ui/                          # DemandEngine, NotificationBanner, etc.
│   │   ├── escrow/                      # PlugHubTerminal
│   │   └── academic/                    # ClassDetailAlertHub
│   └── pages/                           # Home, Marketplace, Timetable, StudyPools, WarRoom
├── supabase/
│   ├── migrations/                      # Versioned database hardening and schema
│   └── functions/                       # Edge Functions and server-authoritative jobs
├── .github/workflows/                   # Automated GH actions
└── tailwind.config.js                   # Obsidian/Cyan/Purple theme
```

---

## Contributor and production readiness

- **Repository status & implementation ledger:** [`docs/REPOSITORY_STATUS.md`](docs/REPOSITORY_STATUS.md) — distinguishes implemented code, automated evidence, live verification and outstanding work.

- Shared coding and security rules: [`AGENTS.md`](AGENTS.md)
- Campus membership verification fallback design: [`docs/campus-verification-fallback.md`](docs/campus-verification-fallback.md)
- Production domain, WebAuthn and Paystack webhook cutover: [`docs/production-domain-cutover.md`](docs/production-domain-cutover.md)

## Quick Start

```bash
# 1. Clone and install
git clone <your-repo>
cd campus-plug
npm install

# 2. Environment
cp .env.example .env
# Edit .env — fill in Supabase URL, anon key, Paystack public key
# Never commit .env or server-side credentials.

# 3. Database
# Run all migrations located in supabase/migrations/
supabase db push

# 4. Edge Function Deployments
supabase login
supabase link --project-ref YOUR_PROJECT_REF
supabase functions deploy --all

# 5. Run Local Server
npm run dev
```

---

## Security Configuration Notes

The repository hardens database authorization, but some controls are platform-level settings and cannot safely be configured from application code.

### Supabase Auth: leaked-password protection

Enable **Leaked Password Protection** in the Supabase Auth settings before production launch. This is a dashboard/project configuration requirement; do not put dashboard credentials, API keys, JWT secrets, database passwords, or other secrets in this repository.

### PostGIS

PostGIS remains installed because the application uses spatial functionality. The extension-managed `public.spatial_ref_sys` table is intentionally not altered by migrations. The known `ST_EstimatedExtent` helper overloads have had direct client execution revoked in migration `049_postgis_api_hardening.sql` so they are not exposed as a public RPC surface.

### Security-definer RPCs

Security-definer functions that are intentionally callable by signed-in users must enforce identity and ownership inside the function. Sensitive worker/admin routines are restricted to trusted server roles. In particular, wallet, escrow, duress, safe-arrival, session-handoff, and related routines are treated as server-authoritative state transitions rather than trusted client parameters.

---

## PlugScore and login streak systems

Login activity is recorded once per UTC calendar day for every authenticated route, not only when the Home page is opened. Streak updates are server-authoritative, refresh the live streak query after each successful update, and clear a used freeze state on the next consecutive active day. Department scores aggregate profile PlugScore by department while normalizing university-name casing and whitespace.

## PlugScore System

Points are managed by PostgreSQL triggers to ensure structural integrity:

| Event | Delta | Trigger |
|---|---:|---|
| Completed sale | +50 | `handle_transaction_update` on `released` |
| EXIF-verified upload | +10 | `update_plugscore_on_event` |
| 5★ review received | +25 | `ratings` insert trigger |
| Lost dispute | -100 | `apply_dispute_penalty()` |

Score range: 0–1000, starting at 500 on signup.

---

## Production Checklist

- [ ] Enable Supabase **Leaked Password Protection** in Auth settings
- [ ] Switch Paystack to live keys (`pk_live_` / `sk_live_`) using the provider's secret-management system; never commit keys
- [x] Frontend hosted at `https://michaelkage.github.io/campus-plug67/`
- [x] WebAuthn RP ID configured as `michaelkage.github.io` with origin `https://michaelkage.github.io` (the repository path is not part of the origin)
- [ ] Deploy Edge Functions with `supabase functions deploy --all`
- [ ] Configure GitHub Actions secrets without printing or committing their values
- [ ] Enable Supabase Point-in-Time Recovery
- [ ] Verify `pg_cron` routines for Anti-Ghosting features
- [ ] Test full escrow flow with Paystack test card on staging
- [x] Run disposable buyer/seller escrow lifecycle integration (Paystack + Campus Wallet state transitions, dispute/refund handling, idempotency and settlement races) in the Browser E2E workflow; this does not simulate a real provider charge or bank transfer
- [ ] Run `npm run test:security:all` before release

---

## Terms and Conditions

By deploying, interacting with, or registering on Campus Plug, users and administrators agree to the following conditions:

1. **Escrow Liability**: Campus Plug provides a 7-state escrow framework for peer-to-peer transactions. The platform acts strictly as a neutral software custodian. We are not legally liable for damaged, stolen, or misrepresented physical goods exchanged during physical meetups.
2. **Device Fingerprinting & Banning**: The platform actively fingerprints hardware (`visitorId`) to prevent fraud. By using the platform, you consent to hardware tracking for security purposes. Administrators reserve the right to permanently ban devices found violating our trust signals.
3. **Academic Integrity**: The Note Marketplace and Study Pools are for supplemental academic use. Uploading copyright-infringing exam materials or restricted intellectual property is strictly prohibited and will result in account termination.
4. **Dispute Resolution**: Any disputes initiated inside the PlugHub Terminal will freeze funds. Users agree to abide by the final arbitration decision provided by the platform administrators or automated dispute algorithms.
5. **Data Privacy**: Profile details, location beacons, and chat records are stored securely, but we maintain the right to intercept and scan chats (via the AI proxy) strictly to prevent off-platform scam attempts or prohibited activities.

*These terms are subject to change. Ensure you consult with a legal professional before launching commercially.*

---


## Phase 4 visual and interaction system

The authenticated shell uses a restrained, theme-aware campus grid and ambient light, with route/page entrance motion, tactile card and button states, polished navigation surfaces, animated loading placeholders, and responsive bottom navigation. Motion is intentionally limited to opacity and small transforms so it stays lightweight; the app's **Reduce motion** preference is combined with the operating-system preference and is respected by Framer Motion as well as CSS.

Settings exposes all three supported display modes: **Material Light**, **Material Dark**, and **AMOLED**. The mobile **More** sheet supports Escape-to-close, keyboard focus containment, safe-area spacing, and automatic dismissal after navigation. Focus rings, high-contrast states, and reduced-motion fallbacks remain available.

## Academic timetable updates

The authenticated app exposes `/timetable` (also available from the mobile **More** menu). Students see class sessions for their university, including course code, time, venue, lecturer, attendance requirements, online class links, Google Drive folders and materials links. Every entry is marked **confirmed** or **provisional** so an unverified group-chat message is not presented as fact.

Platform admins can add or edit entries in the timetable editor. Paste a normal WhatsApp group export (including `[date, time] sender:` lines), one or multiple course announcements, Zoom invitation text, or a weekly calendar summary, then use **Scan message & fill fields**. The scanner groups follow-up reminders and Zoom invites under the matching course, ignores unrelated chat, uses only actual Zoom join URLs (not calendar/ICS URLs), and flags conflicting meeting times. WhatsApp message timestamps are never mistaken for class dates. Weekly timetable rows become undated reference drafts; choose a real occurrence date before publishing. Each class keeps its own attendance form, Drive folder, online-class and materials links; date/time lines before the first course heading are treated as shared and flagged for review. Review each card, correct missing fields and choose provisional/confirmed status individually before publishing the whole batch. The scanner recognises day-first Nigerian dates (including forms such as `12th January, 2027`), numeric day/month/year dates, common time ranges and supported class links. It is deliberately conservative: it never invents a missing date or time, and it displays a review list for fields it could not confidently identify. Review and correct every extracted field before publishing. The raw message is stored in the admin-only `academic_class_update_evidence` table and is never returned by the student timetable query. Publishing or materially changing a session sends a class notification to other students at that university. The editor also has **Copy workflow JSON**: after reviewing the extracted fields, copy one timezone-normalized JSON object or a complete array for the protected GitHub Actions publisher. Multi-class batches can also be published directly from the editor; the database saves the full batch atomically. This is useful when sending an announcement here for extraction; use the returned structured data as the starting draft, then verify it against the original group message before publishing.

### Publish a batch from GitHub Actions

The `.github/workflows/academic-timetable-publish.yml` workflow supports `workflow_dispatch` for up to 30 class sessions in one JSON payload. It uses the existing server-side GitHub Actions secrets `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`; the service-role key is never exposed to the browser or printed by the workflow.

Open **GitHub → Actions → Publish academic timetable updates → Run workflow**. Supply one JSON object or an array. Required fields are `university`, `course_code`, `title`, and `starts_at` (ISO 8601 with timezone). Optional fields include `ends_at`, `department`, `programme`, `level`, `lecturer`, `venue`, `attendance_required`, `attendance_notes`, `attendance_url`, `class_url`, `drive_url`, `materials_url`, `status`, `verification_status`, and `id` (to update an existing session).

Example:

```json
{
  "university": "University Of Lagos",
  "course_code": "CSC 301",
  "title": "Data Structures",
  "starts_at": "2027-01-12T10:00:00+01:00",
  "ends_at": "2027-01-12T12:00:00+01:00",
  "venue": "LT1, Faculty of Science",
  "attendance_required": true,
  "attendance_notes": "Bring your student ID and sign the attendance sheet.",
  "drive_url": "https://drive.google.com/drive/folders/REPLACE_WITH_CLASS_FOLDER",
  "verification_status": "confirmed"
}
```

The workflow validates the payload and calls the restricted `save_academic_class_sessions_batch` database function once. The database publishes all 1–30 sessions in one atomic database transaction: if any item fails validation or authorization, the entire batch rolls back. The original source message and group name are attached privately to each saved session for audit. Its service-role credential is read only from GitHub Actions secrets. The workflow never prints the raw group-chat message. Do not mark an announcement confirmed unless the source clearly confirms it.

## Security Policy

See [SECURITY.md](SECURITY.md) for supported versions and vulnerability reporting.

## Department API runtime

The Rust/Axum Department API is a separate service rooted at `department-api/`. It uses the dedicated, least-privilege PostgreSQL login configured as Render's `DATABASE_URL`; it must never use a Supabase service-role connection string.

- `GET /healthz` is the liveness endpoint. It confirms that the process is responding.
- `GET /readyz` is the readiness endpoint. It returns HTTP 200 only when PostgreSQL can execute a lightweight query, and HTTP 503 when the database is unavailable. Render uses this endpoint for service health.
- CORS permits only GET, POST, PATCH and OPTIONS; origins are controlled by the comma-separated `CORS_ORIGINS` environment variable.
- The request body limit is 1 MiB. Department sessions remain separate from Supabase Auth sessions.
- Every authenticated API request reloads the student's active status, department role and onboarding state from PostgreSQL; role changes take effect immediately rather than waiting for a JWT to expire.
- Password changes and departmental role changes increment an account authentication version, invalidating previously issued tokens. Accounts created before this migration must sign in again once it is applied.
- Single-student imports are scoped to the signed-in administrator's own department and never overwrite an existing matric-number account. Duplicate imports return HTTP 409.

The frontend may override the Department API base URL with `VITE_DEPARTMENT_API_URL`. The existing default URL remains supported.

The Department Portal supports single and CSV student imports (up to 100 records per import), role assignment by matric number without exposing a student directory, department announcements, study resources, request review, moderation reports, and attendance scheduling. Department administrators receive aggregate attendance totals only. Class officers can export detailed attendance only for sessions they created. Students see their own check-in status and timestamp in the session list; attendance records for other students are not included in that response.

### Department API checks

From `department-api/` run:

```bash
cargo fmt --all -- --check
cargo check --all-targets
cargo clippy --all-targets -- -D warnings
cargo test --all-targets
```

The Department API workflow runs these checks when its source or departmental schema migrations change on `main` or in a pull request targeting `main`.


## Phase 5 — Student experience and session reliability

Phase 5 begins by fixing the two reliability problems that interrupt everyday student use:

- **Stale deployment chunks:** Vite lazy-route preload failures trigger one guarded reload so a tab left open across a deployment can fetch the current asset manifest. A repeated failure is allowed to reach the React error boundary instead of entering a reload loop. The Workbox static-asset cache name is versioned so old cached script/style entries are retired.
- **Remember me:** password and passkey sign-in share the same preference. When enabled, Supabase keeps the refresh session in device-local storage; when disabled, the session is stored in tab-scoped session storage and is cleared when that tab is closed. The sign-in screen explains that the option should be disabled on shared devices.
- **Session restoration:** initial session lookup and auth-state events are versioned so a late initial read cannot overwrite a newer sign-in/sign-out event. Bootstrap failures are logged and release the loading gate instead of leaving the app stuck on its loading screen.
- **Student day view:** the home dashboard shows today's university-scoped classes, start/end times, venues, attendance requirements, confirmed/provisional status and safe class-resource links. It refreshes periodically and provides a direct route to the full timetable.
- **Weekly academic command centre:** a rolling seven-day view surfaces upcoming classes, dates, times, venues, attendance-required flags, a count of upcoming attendance requirements, and direct attendance/resource links when available. Empty and error states are explicit; no attendance is marked automatically.
- **Regression coverage:** `scripts/phase5-session-recovery-regression.mjs` is part of `npm run test:platform-integrity`.

Session persistence is not an indefinite login guarantee: Supabase access/refresh-token validity, server-side revocation, and account security policies still apply. Signing out removes the session from both browser storage locations.


## Direct-message controls and notifications

Direct marketplace conversations support sender-only message editing and soft deletion during the first 60 seconds, enforced by the database rather than only by the UI. Deleting a photo/video message atomically replaces its content with a visible placeholder and clears its private attachment metadata; the authenticated role has no broad message UPDATE privilege, and the database rejects receiver edits, expired deletes, and attachment-metadata changes outside the delete transition. Transaction-linked messages retain their evidence record. Messages can be forwarded to another existing conversation, with text rechecked by Trust Guard and private media copied into the recipient-scoped storage path. Forwarding creates a new message and an audit event rather than changing the original.

The notification inbox refreshes in real time and on a 30-second safety interval, reconciles unread counts after read operations, and routes new-message notifications directly into the matching conversation (including its transaction context). The runtime debugger is hidden by default. A developer can temporarily reveal its draggable launcher with **Ctrl/Cmd + Shift + D** ; URL parameters never enable the debugger. On touch-only devices, connect a keyboard to use the same shortcut; the debugger remains unavailable otherwise. The launcher position is saved locally, while visibility resets to off on a fresh page load.


## Passkeys and biometric sign-in

Campus Plug uses Supabase Auth's native WebAuthn passkey APIs. A student must sign in and verify the email linked to their existing Campus Plug account before enrolling. Sign-in is discoverable and does not require typing an email: the browser or operating system presents the available passkeys. Depending on the device and browser, students can approve with Face ID, Touch ID, fingerprint, Windows Hello, a device PIN, a synced password manager, or a cross-device QR/hybrid flow. Campus Plug never receives biometric templates or private key material.

**Production setup is automated:** the Supabase deployment workflow enables native passkeys through the Supabase Management API and verifies the relying-party display name (`Campus Plug`), RP ID (`michaelkage.github.io`) and origin (`https://michaelkage.github.io`). Local Supabase uses the exact origin `http://localhost:5173` in `supabase/config.toml`; the app does not advertise passkeys on other ports or `127.0.0.1`, which are not in the configured relying-party origins. Keep the production RP ID stable after enrollment; changing it invalidates existing passkeys.

The native API is experimental in the current Supabase JS release. The previous custom passkey credential store is not imported into Supabase Auth; anyone who enrolled through the old custom flow must sign in with their password and register a fresh native passkey.

Academic department/faculty chats also support sender-only edit and soft-delete during the first 60 seconds, plus forwarding to another room the student already belongs to. Forwarded text is re-scanned by Trust Guard; media is copied to a new member-scoped private-storage path. The database trigger and RLS policy enforce the edit/delete window independently of the UI.


### Runtime debugger safety

- Disabled by default; URL query parameters never enable it. The legacy `?debug=1` parameter is removed from the address bar.
- Reveal it with **Ctrl/Cmd + Shift + D**. The diagnostic panel is docked and click-through outside its own panel, and Escape closes it.
- Authentication releases the app as soon as Supabase returns a valid session; profile enrichment and device registration continue in the background so a slow secondary check cannot freeze the whole interface.


### Opportunity expiry and eligibility gate

Campus Opportunities stores an explicit `expires_at` date when one is known (backfilled from the verified application deadline). Listings with no confirmed closing date receive a 30-day editorial freshness expiry (not an invented application deadline), and must be re-verified to remain active. The active feed automatically hides expired application windows and ended events; students can switch on **Show expired** to see closed listings and their status. Published listings must contain eligibility text. Active external application links are unlocked through the profile-based eligibility matcher described below, not a self-attestation checkbox.

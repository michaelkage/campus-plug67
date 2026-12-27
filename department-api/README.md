# Campus Plug Department API

Rust/Axum service for the departmental student platform. It is additive: the existing
Supabase Auth identity, React marketplace, wallet, escrow, and offline handoff remain
unchanged.

## Runtime

- Render runtime: Rust
- Root directory: `department-api`
- Build: `cargo build --release`
- Start: `./target/release/campus-plug-department-api`
- Health check: `/healthz`

Required environment:
- `DATABASE_URL`: private PostgreSQL connection string for the existing Supabase project. On Render, use the Supabase **shared Session pooler** (IPv4, port `5432`), not the direct `db.<project-ref>.supabase.co` endpoint (IPv6-only on projects without the IPv4 add-on). Copy the exact pooler host from Supabase → Connect → Session pooler. Authenticate with the dedicated role using username `cp_department_api_login.<project-ref>` and require TLS (`sslmode=require`). The shared Session pooler supports persistent connections and prepared statements.
- `DEPARTMENT_JWT_SECRET`: independently generated random secret of at least 32 characters.
- `SUPABASE_URL`: Campus Plug Supabase project URL (server-side identity verification only).
- `SUPABASE_ANON_KEY`: Supabase publishable key used with the Auth `/user` endpoint to validate a caller's access token. This is not a service-role secret.
- `CORS_ORIGINS`: comma-separated exact frontend origins, including the deployed GitHub Pages origin.
- `PORT`: supplied by Render.

Do not put database credentials or the JWT secret in GitHub Pages/Vite variables.

## Render-to-Supabase connectivity

Render web services use IPv4 networking. Supabase direct database endpoints are IPv6-only
unless the project has the IPv4 add-on, so a direct `db.<project-ref>.supabase.co:5432`
URL can fail at startup with a network-unreachable error even when `DATABASE_URL` is set.
Use the shared **Session pooler** connection copied from the Supabase Connect dialog instead.
It is IPv4-compatible, uses port `5432`, and supports prepared statements.

For the dedicated department login, the shared-pooler username format is
`cp_department_api_login.<project-ref>`. Keep the database password only in Render's
`DATABASE_URL`; never commit it or place it in a Vite/GitHub Pages variable. Do not guess
the pooler hostname from the region: copy the exact hostname shown in the Connect dialog.

## Database

Apply `supabase/migrations/20261223120000_department_platform.sql` to the existing Supabase
project using the normal reviewed migration process. The API uses a privileged
server-side database connection. Browser roles are explicitly denied access to
departmental tables. Use a dedicated least-privilege database login in production;
do not expose the Supabase service-role key to the browser.

## Student onboarding

The import endpoint creates an account with the student's surname (lowercase) as the temporary
password, stored only as an Argon2id hash, and sets `must_change_password=true`.
Students sign in at `/department-login` with their matric number and this department-only
password, then choose a new password of at least 12 characters. This does not create or
enable a Campus Plug account; students may optionally link the identities themselves later. Imports are
restricted to the `department_admin` role.

The first department administrator must be provisioned out-of-band by a trusted
operator after migration. Never seed a shared administrator password in source
control. A student import list should be validated against the university's current
official register before loading.

## Current API

- `GET /api/v1/departments` (public names only)
- `POST /api/v1/auth/link-campus-plug` (one-time proof of both accounts)
- `POST /api/v1/auth/campus-plug` (exchange a verified Campus Plug session for a department session)
- `PATCH /api/v1/auth/integration` (student-controlled opt-in / opt-out)

- `POST /api/v1/auth/login`
- `GET /api/v1/auth/me`
- `PATCH /api/v1/auth/password`
- `GET|POST /api/v1/attendance/sessions`
- `POST /api/v1/attendance/check-in`
- `POST /api/v1/attendance/sessions/:id/cancel`
- `GET|POST /api/v1/feed`
- `GET /api/v1/resources`
- `POST /api/v1/reports`
- `POST /api/v1/admin/students`

## Security boundary / remaining rollout gates

Attendance is server-validated against the scheduled session window and enforces one
record per student/session. A short-lived, single-use nonce challenge and per-student
rate limit protect check-in against replay. Browser signals cannot prove human presence;
retain an operational physical-attendance policy and anomaly review.

Email delivery and delayed attendance exports require the separate Render worker and
valid mail-provider credentials. The Department Portal includes scoped resource writes,
moderation reports, request submission/review, department chat, student imports, and
attendance exports. Existing Campus Plug marketplace chat remains untouched.


## Deployment sequence

1. Apply the migration to the existing Supabase database.
2. Approve the Render API Blueprint at the dashboard link in the deployment notes.
   Enter `DATABASE_URL` in Render's environment UI; do not paste it into Git.
3. Set GitHub repository Actions variable `VITE_DEPARTMENT_API_URL` to the API origin,
   then run the existing Pages workflow.
4. Provision the first administrator with the bootstrap binary.
5. Import the verified register with the bulk admin endpoint or add students individually. The bulk endpoint does not return student identity details to the administrator.
6. The separate `render.worker.yaml` worker needs a paid Render worker plan plus
   `RESEND_API_KEY` and `ATTENDANCE_FROM_EMAIL`. It is not part of the free API
   Blueprint and cannot send email until these are configured.

The default surname credential is a bootstrap password only. Students are blocked
from departmental API features until they set a new 12-character minimum password.
The API uses a short-lived one-time attendance challenge but cannot prove that a
human is physically present; supervisors must use operational controls as well.
\n\nThe API tables remain inaccessible to Supabase `anon` and `authenticated` roles; only the trusted backend role receives the departmental table policies. Student administrators do not receive a directory or student profiles. Role assignment is performed by matric number and cannot grant another administrator role. Individual attendance registers are limited to the officer who created the session; department administrators receive aggregate counts.\n
CI formats the Rust workspace, then runs cargo check, strict Clippy, and all Rust tests.


## Unified identity and opt-out

A student first signs in to Campus Plug, then proves their existing departmental account once using their matric number and current department password. The API independently validates the Supabase access token with the Auth user endpoint, verifies the department password, and stores a one-to-one link to the Supabase Auth UUID. Future Department Plug sessions use the Campus Plug access token; the student does not need to keep a second password in daily use. After linking, the main Campus Plug sign-in accepts either the linked email or matric number with the Campus Plug password through the rate-limited `sign-in-with-matric` Edge Function. Separate matric/department-password login remains supported at `/department-login`.

Opting out sets `campus_plug_enabled=false`. Integrated Department Plug tokens are rejected on subsequent API calls; the Campus Plug account and department record remain intact, and the separate department login remains available. The `cp_departments` registry is university-scoped. The active UNILAG catalogue contains 98 departments across the university's 19 faculties, aligned with its official 1 August 2025 structure ([UNILAG announcement](https://unilag.edu.ng/when-the-future-calls-unilag-answers-with-new-faculties-and-a-new-vision/)). The former `Building Department` name remains inactive as a legacy alias so existing student records are preserved.

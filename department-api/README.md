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
- `DATABASE_URL`: private PostgreSQL connection string for the existing Supabase project.
- `DEPARTMENT_JWT_SECRET`: independently generated random secret of at least 32 characters.
- `CORS_ORIGINS`: comma-separated exact frontend origins, including the deployed GitHub Pages origin.
- `PORT`: supplied by Render.

Do not put database credentials or the JWT secret in GitHub Pages/Vite variables.

## Database

Apply `supabase/migrations/20261223120000_department_platform.sql` to the existing Supabase
project using the normal reviewed migration process. The API uses a privileged
server-side database connection. Browser roles are explicitly denied access to
departmental tables. Use a dedicated least-privilege database login in production;
do not expose the Supabase service-role key to the browser.

## Student onboarding

The import endpoint creates an account with the student's surname as the temporary
password, stored only as an Argon2id hash, and sets `must_change_password=true`.
The student must change it to a password of at least 12 characters. Imports are
restricted to the `department_admin` role.

The first department administrator must be provisioned out-of-band by a trusted
operator after migration. Never seed a shared administrator password in source
control. A student import list should be validated against the university's current
official register before loading.

## Current API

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
record per student/session. Browser signals cannot prove human presence; production
rollout must add challenge issuance/verification, rate limits, anomaly review, and
a physical attendance policy. Do not advertise QR/nonce attendance as macro-proof.

Email recovery and delayed attendance exports require an approved mail provider and
worker credentials; these are not enabled until configured. Chat media moderation,
resource writes, and admin report-review endpoints are follow-on API work. Existing
Campus Plug chat remains untouched.


## Deployment sequence

1. Apply the migration to the existing Supabase database.
2. Approve the Render API Blueprint at the dashboard link in the deployment notes.
   Enter `DATABASE_URL` in Render's environment UI; do not paste it into Git.
3. Set GitHub repository Actions variable `VITE_DEPARTMENT_API_URL` to the API origin,
   then run the existing Pages workflow.
4. Provision the first administrator with the bootstrap binary.
5. Import verified students with the admin API. The current import route accepts one
   JSON student record per request.
6. The separate `render.worker.yaml` worker needs a paid Render worker plan plus
   `RESEND_API_KEY` and `ATTENDANCE_FROM_EMAIL`. It is not part of the free API
   Blueprint and cannot send email until these are configured.

The default surname credential is a bootstrap password only. Students are blocked
from departmental API features until they set a new 12-character minimum password.
The API uses a short-lived one-time attendance challenge but cannot prove that a
human is physically present; supervisors must use operational controls as well.
\n\nThe API tables remain inaccessible to Supabase `anon` and `authenticated` roles; only the trusted backend role receives the departmental table policies.\n
CI formats the Rust workspace, then runs cargo check, strict Clippy, and all Rust tests.

# Campus Plug Rust Re-architecture Audit

## Audit baseline

- Repository: `michaelkage/campus-plug67`
- Branch audited: `integration/m16-m17-financial-operations`
- Base commit: `41833314d06f72d0f40d16eb0ba6996cc9b7bb07`
- Scope: complete recursive Git tree inventory (517 tracked paths), package manifest, Vite/PWA configuration, application entry and Supabase client, offline transaction persistence and synchronization, offline handoff verification, escrow lifecycle, critical Edge Functions, financial/security migrations, regression scripts, and existing release controls.
- This is a source audit. No production credentials, live payment calls, production writes, or deployments were used.

## 1. Repository inventory

The recursive tree contains 517 tracked paths:

| Area | Files/paths | Role |
|---|---:|---|
| `src/` | 176 | React application, contexts, components, hooks, domain and feature modules, tests |
| `supabase/` | 229 | 147 SQL migrations, 27 Edge Functions, shared function code, tests, audit SQL and config |
| `scripts/` | 43 | Regression, readiness, smoke, migration normalization and E2E support |
| `.github/` | 14 | CI, validation, maintenance, deployment and operations workflows |
| `docs/` | 10 | Financial, security, phase and architecture documentation |
| `e2e/` | 2 | Playwright smoke and student journey |
| `public/` | 10 | PWA icons, manifest and static assets |
| Root tooling/config | remainder | npm, TypeScript, Vite, Tailwind, ESLint, Vitest and Playwright |

The 176 source paths include 28 page modules, 56 component modules, 4 contexts, 7 hooks, 46 library modules, feature/domain modules, generated database types and unit tests.

### 1.1 Frontend feature map

- Marketplace: listings, search, seller inventory, listing cache/repository.
- Transactions and escrow: PlugHub, live meetup, lifecycle, escrow hooks and status presentation.
- Offline: IndexedDB transaction outbox, offline handoff voucher/receipt, synchronization engine, network status and service-worker behavior.
- Wallet: wallet dashboard, micro-escrow, seller payout settings.
- Gear rentals and services: rental lifecycle, booking actions, dispute workflows.
- Chat and social: marketplace chat, notifications, read receipts, demand broadcast/beacon, study pools and academic workspace.
- Identity/security: authentication context, passkeys, device signals, GPS spoof telemetry, EXIF validation, session handoff.
- Admin/operations: transaction timelines, dispute/jury tools, payout operations, integrity and trust signals.
- UI foundation: navigation, theme, dialogs, accessibility, error boundaries and runtime diagnostics.

### 1.2 Edge Function inventory

There are 27 function entry points:

1. `admin-gear-rentals`
2. `admin-refund-escrow`
3. `ai-chat-scan`
4. `ai-proxy`
5. `beacon-matcher`
6. `calculate-trending`
7. `create-wallet-funding-intent`
8. `fund-wallet`
9. `join-pool`
10. `maintenance-cleanup`
11. `manage-payout-recipient`
12. `passkey-auth`
13. `paystack-webhook`
14. `process-dispute`
15. `process-growth-events`
16. `process-paystack-payouts`
17. `reconcile-paystack-refunds`
18. `reconcile-paystack-transfers`
19. `reconcile-pending-payments`
20. `release-escrow`
21. `resolve-gear-rental-dispute`
22. `resolve-paystack-payout-attention`
23. `safe-arrival`
24. `security-gate`
25. `session-handoff`
26. `verify-listing-images`
27. `verify-payment`

The shared runtime currently centralizes Supabase client construction, bearer/API-key parsing, service-role request recognition, CORS, user lookup and JSON response generation in `supabase/functions/_shared/auth.ts`. Rate limiting is shared separately.

### 1.3 SQL/database inventory

The repository contains 147 SQL migration files, plus migration documentation, audit SQL and Supabase configuration. Database responsibilities include:

- Identity, university membership, profiles and device security.
- Listings, inventory, catalog matching, marketplace and demand broadcasts.
- Transactions, escrow, offline vouchers, Safe Swap and meetup checks.
- Wallet balances, PlugCredit, payment events, financial ledger and journal.
- Paystack payment verification, transfers, payouts and refunds.
- Disputes, jury cases, verdicts, evidence and audit logs.
- Chat, notifications, study groups, gigs, services and gear rentals.
- Retention, idempotency, observability and platform integrity.

SQL is not considered disposable glue. PostgreSQL owns atomicity, RLS, row locks, constraints, triggers, security-definer functions and authoritative financial transitions. These remain in PostgreSQL during the Rust migration.

## 2. Existing dependency and execution cost map

### 2.1 Production npm dependencies

| Package | Current use | Rust target |
|---|---|---|
| `react`, `react-dom` | Component tree and DOM rendering | Leptos + WASM |
| `react-router-dom` | Client routing | Leptos Router |
| `@tanstack/react-query` | Remote query cache/mutations | Typed repository and bounded cache |
| `@supabase/supabase-js` | Auth, PostgREST, Realtime, Storage, Functions | SQLx + reqwest + WebSocket + Auth/Storage adapters |
| `@simplewebauthn/browser` | Browser WebAuthn ceremony | Browser WebAuthn adapter; server verification in Rust |
| `@fingerprintjs/fingerprintjs` | Device correlation signals | Browser adapter; never an identity authority |
| `date-fns` | Date formatting/calculation | `time` |
| `dompurify` | HTML sanitization | Avoid unsafe HTML; Rust sanitizer for allowed rich text |
| `exifr` | Image EXIF inspection | Rust EXIF parser where target support is proven |
| `framer-motion` | UI animation | CSS/Web Animations API |
| `html2canvas` | Browser screenshot/canvas rendering | Browser Canvas adapter |
| `jspdf` | PDF output | `printpdf` or `lopdf` |
| `lucide-react` | Icon components | SVG assets / Leptos components |
| `qrcode.react` | QR rendering | `qrcode` crate + SVG |
| `react-dropzone` | Browser file selection | File API adapter |
| `react-hot-toast` | Toast UI | Leptos notification component |
| `@material/web` | Material Web UI | Native Rust UI components/CSS |
| `@material/material-color-utilities` | Theme/color utilities | Precomputed theme tokens or small Rust color module |

### 2.2 Development and build dependencies

- Vite and React plugin: replace with Trunk or an equivalent reproducible WASM build pipeline.
- TypeScript: replace application typechecking with Rust compiler checks.
- ESLint and TypeScript ESLint: replace with rustfmt and Clippy.
- Vitest, jsdom and Testing Library: replace domain tests with Cargo tests; retain browser E2E coverage using Playwright until browser test parity is established.
- fake-indexeddb: browser persistence tests move to browser-level integration tests plus pure Rust state-machine tests.
- Supabase CLI: retain for local PostgreSQL, migration application, generated schema types where needed and function compatibility during transition.
- Tailwind/PostCSS: may remain as CSS tooling initially; replacing the styling toolchain is not a performance-critical first milestone.
- Node scripts: replace deterministic repository validators and build orchestration with Rust `xtask` after behavior parity tests exist.

### 2.3 Measured and inferred costs

Confirmed from source:
- The IndexedDB transaction store opens/closes a database for each operation.
- `listActiveLocalTransactions` currently reads all rows via `getAll()`, then filters in JavaScript.
- `purgeStaleLocalTransactions` reads all rows before deleting non-owner records (except the handoff receipt kind).
- Offline synchronization serially iterates queued rows and only dispatches the explicitly permitted handoff receipt RPC.
- The escrow hook loads transaction state, subscribes to realtime changes, and refreshes state after actions.
- The Supabase browser client persists auth sessions and configures realtime and custom fetch instrumentation.
- Service worker rules explicitly keep Supabase APIs, Storage, and non-GET/HEAD mutations network-only to prevent cross-account private-data cache leakage.

Not yet measured:
- Heap allocation volume by React page.
- JS parse/compile time and route-level bundle size.
- PostgREST query counts and p95/p99 latency.
- Edge Function cold-start and CPU profiles.
- Database query plans and lock contention under production-like concurrency.
- WASM versus JS performance on target mobile devices.

Do not claim a speed or memory improvement until these are benchmarked against the same fixtures and hardware.

## 3. Critical behavioral contracts discovered

### 3.1 Transaction lifecycle

The primary transaction statuses represented in the current lifecycle are:

- `pending`
- `locked`
- `meetup_initiated`
- `release_requested`
- `disputed`
- `released`
- `cancelled`
- Legacy persisted `completed`

The frontend lifecycle also distinguishes transaction resolution from seller payout settlement. `released` does not prove that the seller was paid. Payout states include pending, approved for settlement, processing, needs attention, paid and failed.

The Rust domain model must retain this distinction and treat unknown database statuses as an explicit compatibility/error case, not silently map them to a successful terminal state.

The full transition graph must be extracted from the current authoritative PostgreSQL `process_escrow_action` implementation and related triggers before encoding transition authorization in Rust. The Rust layer must not independently authorize or perform payout transitions.

### 3.2 Dispute

- Disputes may be opened from locked, meetup-initiated and release-requested states, subject to the release deadline.
- Both buyer and seller may be claimant.
- The database row lock serializes dispute creation.
- A disputed transaction pauses automatic settlement.
- Jury decisions are immutable after decision/closure.
- Verdict processing is service-role/admin-authorized and database-transactional.

### 3.3 Offline handoff

- Ticket version is currently v1.
- Token material is 32 random bytes encoded as base64url.
- SHA-256 token hash is compared with the server-provided commitment.
- Ticket fields are bound to voucher ID, transaction ID, buyer, seller, amount, safe zone and expiry.
- Local clock is explicitly not authoritative for expiry; PostgreSQL decides at synchronization.
- The outbox only replays `confirm_offline_handoff`.
- Wallet transfer, payment, escrow release, dispute, payout, chat send and QR issuance are not accepted by the offline dispatcher.

Rust must preserve this strict command allowlist and server-side expiry/one-time-use enforcement.

### 3.4 Financial safety

- Profile and legacy wallet balances are guarded against direct client mutation.
- Idempotency claims use insert-wins semantics and a unique key to ensure a single claimant.
- Financial journal/ledger and payment event tables are database-backed.
- Refund/payout serialization and provider reconciliation are server-side workflows.
- Monetary values must use integer minor units with explicit currency and conversion boundaries. Do not assume every existing `amount` column is kobo until its schema and all call sites are verified.

### 3.5 Authentication and browser platform boundaries

- WebAuthn registration/authentication requires browser-owned ceremonies and server-side challenge/signature verification.
- Supabase Auth currently provides user sessions and token validation.
- IndexedDB, Service Worker, DOM, Canvas, File/Blob, Push and browser credential APIs remain browser boundaries.
- Paystack is an external provider boundary.
- Supabase Auth/Storage/Realtime/PostgREST are platform interfaces; they can be called from Rust but are not replaced by a Rust crate.

## 4. Proposed Rust workspace and crate mapping

| Crate | Responsibility | Target |
|---|---|---|
| `campus-domain` | Transaction, escrow, dispute, wallet, listing and identity types | native + wasm |
| `campus-crypto` | Offline token hashing, commitments, canonical encoding and signature primitives | native + wasm |
| `campus-storage` | PostgreSQL repositories, transactions and idempotency | native |
| `campus-payments` | Paystack verification, webhook handling, payout/refund orchestration | native |
| `campus-auth` | Session validation, WebAuthn server ceremonies, authorization | native |
| `campus-api` | Axum HTTP API, middleware and application state | native |
| `campus-web` | Leptos application and routes | wasm |
| `campus-browser` | IndexedDB, WebAuthn browser calls, files, notifications, service worker bridge | wasm |
| `campus-benchmarks` | Criterion baselines and regression comparisons | native |

Recommended dependencies are selected per crate, not all placed in a universal dependency list:
- Shared: serde, thiserror, uuid, time, bytes.
- Crypto: sha2, hmac, subtle, rand, base64.
- API: tokio, axum, tower, tracing, reqwest.
- Storage: sqlx with PostgreSQL and compile-time checked queries where practical.
- Auth: webauthn-rs and JWT validation libraries compatible with the current Supabase token model.
- Web: leptos, leptos_router, wasm-bindgen, web-sys, js-sys.
- Tests: criterion, proptest, tokio test utilities.

Polars/Arrow are not justified for normal marketplace or escrow workloads. Wasmtime is not justified for first-party features. Rayon, DashMap, Crossbeam and custom allocators are conditional on profiling rather than blanket dependencies.

## 5. FFI and platform boundary

Only thin browser adapters should remain in JavaScript:
- Register/bootstrap the WASM module and service worker.
- Convert browser-native File, Blob, Credential, CryptoKey, DOM and IndexedDB objects to the Rust adapter's supported types.
- Call browser APIs that cannot be invoked as ordinary Rust functions.
- Dispatch events and expose the minimum callback surface required by browser APIs.

Rust owns validation, state transitions, cryptographic verification, retry scheduling, payload parsing and application decisions.

No service-role key, Paystack secret or database credential may be compiled into WASM or shipped to the browser.

## 6. Optimization constraints

- Prefer borrowed slices, `Bytes`, `Cow` and fixed-size arrays where they simplify ownership and avoid copies.
- Use `SmallVec` only for measured small bounded collections.
- Use `rkyv` only for trusted/versioned local payloads after migration and schema-evolution tests; keep JSON at public interoperability boundaries.
- Use integer money types and checked arithmetic.
- Use Tokio for network-bound server workloads; do not introduce async into CPU-only domain functions.
- Use Rayon only for sufficiently large CPU-bound batches.
- Do not use lock-free structures where a simple immutable snapshot or mutex is faster and easier to prove correct.
- Benchmark the system allocator against mimalloc before selecting a global allocator. Do not apply native allocators to WASM.
- Fat LTO, one codegen unit and panic-abort are release-profile choices, not universal settings for tests, browser debug builds or all dependencies.
- Preserve auditability and database invariants over micro-optimizations.

## 7. Migration and cutover order

1. Complete authoritative schema/transition inventory and capture behavior fixtures.
2. Add a Rust workspace alongside the existing application; do not remove the working frontend.
3. Implement pure shared domain types and property tests.
4. Port offline crypto and voucher validation with cross-language test vectors.
5. Implement repository adapters and server endpoints behind compatibility contracts.
6. Port payment, dispute and passkey operations with database authority retained.
7. Port browser UI and platform adapters incrementally.
8. Run dual implementation comparison in non-production test environments.
9. Benchmark identical workloads and mobile hardware.
10. Cut over only after security, behavioral, migration and operational acceptance.

## 8. Known audit gaps

This audit establishes the full tracked-tree inventory and inspects the principal execution, offline, escrow, authentication, payment and database boundaries. Before declaring the codebase fully mapped, inspect:
- Every Edge Function body and its exact SQL RPC dependencies.
- All 147 migrations for final schema definitions, duplicate/legacy objects, column types and grants.
- Every frontend repository/hook/component for data-access and state ownership.
- Every regression script and browser E2E expectation.
- Generated Supabase database types against the actual migration schema.
- Query plans and runtime telemetry from a safe staging environment.

These are required before implementing a complete replacement. They must not be represented as already completed.

## 9. Safety boundary

This branch is a migration work branch based on the integration branch. It does not authorize production deployment, database migration push, secret changes, payment-provider operations, payout/refund, or escrow release. The existing application remains the source of truth until a separately approved cutover.

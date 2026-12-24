# Phase 18 — Production Readiness

Phase 18 is the release-readiness gate for Campus Plug. It separates repository evidence from checks that require authenticated access to external services. A green CI run is not, by itself, proof that the live production environment is ready.

## 1. Automated repository validation

The production-validation workflow covers:

- Frontend lint, typecheck, unit tests, transaction-state and platform-integrity regressions.
- Security regressions, production-readiness checks, and production build.
- A clean local Supabase migration reset and database behavior tests.
- Edge Function compilation with Deno.
- Full-history secret scanning.
- A live production smoke audit when the required Actions secrets are available.

The final release candidate must have successful checks on its exact `main` commit. Historical runs from earlier commits are not a substitute.

## 2. Migration and database validation — CI ENFORCED

The workflow starts a disposable local Supabase stack, applies the complete migration history to a clean database, and runs the database behavior suite. The production-readiness regression also checks migration-version uniqueness and Edge Function inventory.

A clean local reset proves that the checked-in migrations can be applied in the CI environment. It does not prove that remote migration history is aligned or that a production migration has been deployed.

## 3. Edge Function validation — CI ENFORCED

Every discovered non-shared Edge Function entrypoint is compiled. Compilation does not prove that a function is deployed, has the required secrets, or is healthy in the live project; production health checks remain separate.

## 4. Secret and configuration review — SOURCE VERIFIED; RUNTIME PENDING

Deployment and maintenance workflows reference GitHub Actions secrets and validate required values before invoking protected operations. Source inspection cannot reveal whether those secrets exist, are current, or have the intended least-privilege scope.

Never print secret values into logs, repository files, or evidence documents. Record only presence, scope, rotation status, and an operator-approved verification result.

## 5. Two-user authorization — LOCAL CI COVERAGE; LIVE STAGING PENDING

The repository includes `supabase/tests/two_user_financial_ledger_rls.test.sql`, which exercises separate JWT claim contexts, ledger row isolation, forged ledger insert denial, and private provider-event read denial.

This local database test is not equivalent to two independently authenticated users with separately issued sessions against staging. Complete that live journey with dedicated test accounts, no production funds, and no personal data.

## 6. Backup and recovery — RUNBOOK READY; RESTORE DRILL NOT PERFORMED

`docs/phase/BACKUP_RESTORE_DRILL.md` is the operator procedure for restoring a real Supabase backup or PITR point into a newly created isolated project. It covers database, Storage, Auth, Edge Functions, secrets/configuration, and application acceptance checks.

**Actual backup restoration performed by this repository work: NO.** Do not claim recoverability until an authorized operator completes the runbook, a reviewer verifies the result, and sanitized evidence is retained outside this repository. Never restore a drill backup over production.

## 7. Operational workflow protections

Production deployment, maintenance, location-retention cleanup, and scheduled keep-warm operations are restricted to the `main` ref. A manual workflow dispatch from another branch must not execute production mutations. Supabase deployment after a pull request is permitted only when the pull request was merged into `main`, and it checks out the trusted merge commit.

## 8. Historical validation evidence

PR #139, head `b4ba37a564982edc788bab31b61a226142df429f`, previously completed frontend validation, Gitleaks, live smoke checks, a clean local migration reset, database tests, and Edge Function compilation. That PR was closed without merging. These results apply only to that historical snapshot and are not evidence that the current `main` commit has passed.

## 9. Release decision — NOT YET DECLARED PRODUCTION-READY

Do not declare production readiness or initiate a production deployment solely from source-level checks. Complete these environment-dependent actions:

- [ ] Confirm required GitHub Actions secrets exist, are current, and have least-privilege scope without exposing their values.
- [ ] Run the two-user authorization journey using independently authenticated staging accounts.
- [ ] Complete and review an isolated Supabase backup restoration drill, including Storage and Auth recovery.
- [ ] Verify the deployed maintenance function and scheduled invocation in the intended environment.
- [ ] Verify deployed Edge Function health and required configuration after an explicitly authorized deployment.
- [ ] Confirm the final `main` commit has green Campus Plug CI, Browser E2E, Production Validation, and Rust Core Validation checks.
- [ ] Record operator, reviewer, timestamps, environment, sanitized evidence, and sign-off.

The repository deliberately distinguishes **CI-enforced**, **source-verified**, and **runtime-pending** checks. This prevents a green source pipeline from being mistaken for proof that an external production environment has been tested.

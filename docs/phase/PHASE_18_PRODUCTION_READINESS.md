# Phase 18 — Production Readiness

Phase 18 is the release-readiness gate for Campus Plug. It distinguishes repository/CI evidence from checks that require authenticated access to an external Supabase environment. A green CI run is not, by itself, a production-readiness declaration.

## 1. Production-validation workflow — CI ENFORCED

`.github/workflows/production-validation.yml` runs frontend lint, typecheck, tests, security checks and build; a clean local Supabase migration reset; database behavior tests; Edge Function compilation; Gitleaks; and the configured live production smoke audit.

The integration branch is included in the workflow's pull-request target list. The production-readiness script contains a regression assertion for that trigger.

## 2. Clean Supabase migration reset — CI VERIFIED

The validation workflow starts a local Supabase stack and runs `supabase db reset --local` against a clean local database. The production-readiness script rejects duplicate numeric migration versions.

Latest recorded validation: PR #139, head `b4ba37a564982edc788bab31b61a226142df429f`. The clean migration reset and database behavior test steps completed successfully. PR #139 was closed without merging; it did not deploy or modify production.

## 3. Edge Function compilation — CI VERIFIED

The validation workflow compiled the repository's Edge Functions successfully on the same PR #139 head. This proves source compilation, not that every function is deployed, correctly configured, or healthy in the live Supabase project.

## 4. Secret scanning — CI VERIFIED

Gitleaks completed successfully on PR #139. Repository checks also reject service-role/private credentials exposed through Vite environment variables.

A clean scan does not prove that external GitHub/Supabase secrets are present, current, correctly scoped, or rotated. Secret values must never be copied into repository files or CI logs.

## 5. Production secret/config review — SOURCE VERIFIED; RUNTIME PENDING

Deployment and maintenance workflows reference GitHub Actions secrets and check required values before invoking deployment or maintenance operations. Source inspection cannot reveal whether those secrets exist or whether their values are valid.

Required secret names are documented in the relevant workflows. Do not print secret values as evidence; record only presence, scope, rotation date, and an operator-approved verification result.

## 6. Two-user authorization — LOCAL CI COVERAGE DONE; LIVE STAGING PENDING

The repository includes `supabase/tests/two_user_financial_ledger_rls.test.sql`, which exercises two JWT claim contexts, ledger row isolation, forged ledger insert denial, and private provider-event read denial in local database tests.

This is not equivalent to two independently authenticated users with separately issued sessions against staging. The live test remains pending and must use two dedicated test accounts with no production funds or personal data.

## 7. Backup and recovery — RUNBOOK DONE; RESTORE DRILL PENDING

`docs/phase/BACKUP_RESTORE_DRILL.md` is the operator runbook for restoring a real Supabase backup/PITR point into a newly created isolated project. It covers database, Storage, Auth, Edge Functions, secrets/configuration, and application acceptance checks.

**Actual backup restore performed: NO.** No backup has been restored or verified by this repository change. Complete the runbook with an authorized operator and reviewer, record the backup timestamp and isolated destination, and retain sanitized evidence outside the repository. Never restore over production as a test.

## 8. Repository-verifiable findings — DONE

The repository includes migration-version checks, Edge Function inventory/compilation checks, secret-pattern scanning, local two-user RLS regression coverage, and a production-validation workflow trigger guard for the integration branch.

## 9. Latest validation evidence — PASSED FOR THE TESTED PR SNAPSHOT

The latest integration-targeted validation PR was [PR #139](https://github.com/michaelkage/campus-plug67/pull/139), head `b4ba37a564982edc788bab31b61a226142df429f`.

- Campus Plug CI: passed.
- Frontend lint, typecheck, unit/security/regression tests, and production build: passed.
- Gitleaks: passed.
- Live production smoke audit: passed.
- Clean local Supabase migration reset: passed.
- Database behavior tests: passed.
- Edge Function compilation: passed.

PR #139 was closed without merging, as required for validation-only changes. These results apply to that tested PR snapshot. They do not prove that the changes are present on `main` or deployed to production. The automated Codex review did not complete because its usage limit was reached; no independent Codex review approval is claimed.

## 10. Release decision — NOT YET PRODUCTION-READY

Do not declare production readiness or initiate a production deployment solely from the CI results above. The following external checks remain open:

- [ ] Confirm required GitHub Actions secrets exist, are current, and have least-privilege scope without exposing their values.
- [ ] Run the two-user authorization journey using independently authenticated staging accounts.
- [ ] Complete and review an isolated Supabase backup restoration drill, including Storage and Auth recovery.
- [ ] Verify the deployed maintenance function and scheduled invocation in the intended environment.
- [ ] Verify deployed Edge Function health and required configuration after an explicitly authorized deployment.
- [ ] Record operator, reviewer, timestamps, environment, sanitized evidence, and sign-off.

The integration branch is the active validation base for this work. No production deployment, migration push, provider transfer, refund, or secrets change is authorized by this readiness document.

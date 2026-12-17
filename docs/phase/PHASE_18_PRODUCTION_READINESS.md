# Phase 18 — Production Readiness

Phase 18 is the release-readiness gate for Campus Plug. It separates repository/CI evidence from checks that require authenticated access to external Supabase and GitHub environments. A green CI run is not, by itself, a production-readiness declaration.

## 1. Production-validation workflow — SOURCE PRESENT; INTEGRATION TRIGGER NOT VERIFIED

`.github/workflows/production-validation.yml` defines frontend lint, typecheck, tests, security checks and build; a clean local Supabase migration reset; database behavior tests; Edge Function compilation; Gitleaks; and the configured live production smoke audit.

The workflow's current `pull_request.branches` list does **not** include `integration/m16-m17-financial-operations`. A prior validation-only change proposed adding it, but that PR was closed without merging. Therefore, do not claim that production validation automatically triggers for pull requests targeting the integration branch. The ordinary CI workflow and any manually dispatched validation are separate evidence.

## 2. Clean Supabase migration reset — CI EVIDENCE IS RUN-SPECIFIC

The production-validation workflow starts a local Supabase stack and runs `supabase db reset --local`, followed by database behavior tests. This proves the migrations can be applied in that CI snapshot; it does not prove remote migration history is correct or production is healthy.

## 3. Edge Function compilation — CI EVIDENCE IS RUN-SPECIFIC

The validation workflow compiles repository Edge Function entrypoints. Compilation does not prove that every function is deployed, correctly configured, or healthy in the live Supabase project.

## 4. Secret scanning — SOURCE/CI CHECK ONLY

Gitleaks and repository checks scan committed content and browser-exposed credential patterns. A clean scan does not prove that external GitHub/Supabase secrets exist, are current, correctly scoped, or rotated. Never copy secret values into repository files or CI logs.

## 5. Production secret/config review — RUNTIME PENDING

Deployment and maintenance workflows reference GitHub Actions secrets and validate required values before invoking operations. Source inspection cannot reveal whether those secrets exist or whether their values are valid. Record only presence, scope, rotation date, and an operator-approved verification result; never record the values.

## 6. Two-user authorization — LOCAL CI COVERAGE; LIVE STAGING PENDING

The repository includes `supabase/tests/two_user_financial_ledger_rls.test.sql`, which exercises two JWT claim contexts, ledger row isolation, forged ledger insert denial, and private provider-event read denial in local database tests.

This is not equivalent to two independently authenticated users with separately issued sessions against staging. The live test remains pending and must use dedicated test accounts with no production funds or personal data.

## 7. Backup and recovery — RUNBOOK PRESENT; RESTORE DRILL PENDING

`docs/phase/BACKUP_RESTORE_DRILL.md` documents restoration of a real Supabase backup/PITR point into a newly created isolated project, including database, Storage, Auth, Edge Functions, secrets/configuration, and application acceptance checks.

**Actual backup restore performed: NO.** No backup has been restored or verified by these repository changes. Complete the runbook with an authorized operator and reviewer. Never restore over production as a test.

## 8. Maintenance workflow — SOURCE CONTROLS REQUIRE CI VALIDATION

The scheduled maintenance workflow invokes `maintenance-cleanup` using the service-role credential. Its manual dispatch path must remain restricted to `main`, requests must carry both gateway authentication headers, and its timeout must exceed the bounded retry budget. CI readiness checks enforce these source-level controls; successful execution against the live project remains a separate runtime check.

## 9. Latest validation evidence — SNAPSHOT-SPECIFIC

Validation results must be recorded with the exact PR head SHA and workflow run. A validation-only PR closed without merging does not place its changes on the integration branch or `main`, and it does not deploy production. Never transfer a green result from one SHA to another.

## 10. Release decision — NOT YET PRODUCTION-READY

Do not declare production readiness or initiate a production deployment solely from source-level or CI results. The following external checks remain open:

- [ ] Confirm required GitHub Actions secrets exist, are current, and have least-privilege scope without exposing values.
- [ ] Run the two-user authorization journey using independently authenticated staging accounts.
- [ ] Complete and review an isolated Supabase backup restoration drill, including Storage and Auth recovery.
- [ ] Verify the deployed maintenance function and scheduled invocation in the intended environment.
- [ ] Verify deployed Edge Function health and required configuration after an explicitly authorized deployment.
- [ ] Verify the production-validation workflow trigger behavior for the intended release branch.
- [ ] Record operator, reviewer, timestamps, environment, sanitized evidence, and sign-off.

No production deployment, migration push, provider transfer, refund, or secrets change is authorized by this readiness document.

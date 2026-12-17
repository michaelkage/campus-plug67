# Historical recovery snapshot

> **Status:** Historical document, last refreshed 2026-12-17. This is not the current operational status and must not be used as a deployment checklist. The authoritative release gate is [Phase 18 — Production Readiness](./PHASE_18_PRODUCTION_READINESS.md).

## Why this document exists

This document preserves the recovery narrative created during the June 2026 repository synchronization incident. Its original inventory, priorities, and completion estimates described that point in time only. They are not a reliable description of the current repository, Supabase project, or production deployment.

The old version contained stale statements that the frontend, database migrations, configuration, and Edge Functions were missing. Those statements must not be interpreted as current facts. It also included project-specific deployment instructions and an unverified assertion about exposed environment credentials; those instructions have been removed rather than repeated.

## Current source-of-truth boundaries

- The Git repository and its active integration branch describe version-controlled source, not the contents or health of the live Supabase project.
- Local migration reset and Edge Function compilation in CI establish reproducibility and compile-time validity only.
- A successful production smoke workflow is evidence for the exact workflow run and tested environment at that time; it is not a substitute for independently authenticated staging authorization tests.
- A runbook is not evidence that a backup has been restored. The isolated restore drill remains pending until an authorized operator performs and records it.
- GitHub Actions secret names may be visible in workflow source. Secret values, presence, validity, scope, and rotation status cannot be inferred from this repository.

## Recovery and release controls

1. Use the current repository's migration history and clean local Supabase reset as the source-controlled database baseline. Do not reconstruct schema from generated TypeScript types.
2. Never run `supabase db push`, `supabase functions deploy`, credential rotation, provider transfers, refunds, or other production mutations as an exploratory recovery step.
3. Perform backup restoration only into a newly created isolated Supabase project, following [the backup/restore drill](./BACKUP_RESTORE_DRILL.md). Never overwrite production to test recovery.
4. Keep sanitized evidence, operator/reviewer identities, timestamps, and environment identifiers in the approved operational evidence store, not in this repository.
5. Complete the external release gates in [Phase 18](./PHASE_18_PRODUCTION_READINESS.md) before making any production-readiness claim.

## Historical incident note

The June 2026 recovery plan described a suspected GitHub synchronization incident and a recovery sequence. It did not constitute proof of the state of the remote production database, the presence or absence of credentials, or successful restoration from backup. Any future incident must begin with a fresh, read-only inventory of the affected environment and an approved recovery plan.

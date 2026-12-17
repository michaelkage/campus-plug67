# Campus Plug — Isolated Backup Restoration Drill

**Status: procedure defined; execution pending an operator with Supabase project access.** This document is a controlled runbook, not evidence that a backup has been restored successfully.

## Safety boundary

- Never restore a drill backup over the live Campus Plug project.
- Restore into a newly created, isolated Supabase project in the same region when practical. Confirm its project reference in the Dashboard before proceeding.
- Do not point the production frontend, payment webhooks, scheduled jobs, or Edge Functions at the drill project.
- Use synthetic or appropriately minimized data. Treat any production-derived backup as sensitive personal and financial data.
- Do not put database URLs, passwords, access tokens, service-role keys, JWT secrets, or backup files in GitHub, issue comments, CI logs, or this repository.
- The operator performing the drill must have explicit authorization and a second reviewer must verify the destination project before any restore action.

## Recovery objectives to agree before the drill

Record these values in the drill evidence (not in source control):

| Objective | Required record |
| --- | --- |
| Recovery Point Objective (RPO) | Maximum acceptable age of recovered data; compare selected backup/PITR timestamp with incident time. |
| Recovery Time Objective (RTO) | Maximum acceptable time from declared recovery start to verified application readiness. |
| Backup source | Daily backup timestamp or PITR target timestamp; include provider-reported availability. |
| Destination | Isolated project reference, region, Postgres version, and plan. |
| Operator/reviewer | Names or internal handles and UTC start/end timestamps. |

Do not assume daily backups or PITR are enabled. Verify the actual plan, backup inventory, and earliest/latest PITR restore points in the Supabase Dashboard first. Supabase documents that PITR replaces daily backups while enabled, and that restore operations can make the project inaccessible during recovery.

## Drill procedure

### 1. Preflight

- [ ] Announce the drill and freeze unrelated changes to the drill destination.
- [ ] Confirm the source project and intended isolated destination by project reference, not display name alone.
- [ ] Confirm the destination is empty/non-production and has sufficient compute/storage capacity.
- [ ] Record source Postgres major version, extensions, region, backup timestamp, and expected dataset size.
- [ ] Inventory Supabase Storage buckets and object counts separately; database backups contain Storage metadata, not the underlying Storage API objects.
- [ ] Inventory Auth providers, redirect URLs, SMTP settings, custom roles, Edge Functions, secrets, webhooks, cron jobs, and external integrations. These are not all restored by a database backup.
- [ ] Confirm the destination will not send real email, push notifications, Paystack requests, or scheduled cleanup calls. Disable outbound integrations and cron schedules until explicitly tested.
- [ ] Verify an authorized operator and reviewer are available.

### 2. Restore into the isolated destination

Preferred path for a platform backup/PITR drill:

1. In Supabase Dashboard, open the source project's **Database → Backups** or **Point in Time** page.
2. Select a restore point appropriate to the drill and record its timestamp.
3. Use Supabase's documented **restore to a new project** / duplicate-project workflow. Do not select an in-place restore of the production project.
4. Confirm the new destination project reference and region before confirming the restore.
5. Wait for Supabase to report completion. Record start/end times and any provider warnings.
6. Confirm the destination is accessible and that its database is healthy before proceeding.

For a supplementary logical schema export (not a substitute for a complete platform backup), the current CLI supports:

```sh
supabase --version
supabase db dump --db-url "$SOURCE_DB_URL" --file ./secure-backup/schema.sql
```

The default CLI dump is schema-only and excludes Supabase-managed schemas such as `auth` and `storage`; it does not include data or custom roles unless requested with the relevant flags. Never mistake this schema dump for a complete Campus Plug disaster-recovery artifact. Keep export files encrypted and outside the repository.

### 3. Post-restore database verification

Run read-only checks against the isolated destination using a restricted operator connection. Save query outputs in the drill evidence store, with personal data redacted.

- [ ] Confirm expected schemas, tables, views, functions, triggers, indexes, and extensions exist.
- [ ] Compare migration history with the repository's migration set; investigate missing, extra, or divergent versions.
- [ ] Check core row counts against a source-side baseline captured for the same backup timestamp: profiles, listings, transactions, financial ledger, payment events, disputes, messages, bookings, and rentals.
- [ ] Verify referential integrity and that no critical financial rows are orphaned.
- [ ] Verify ledger totals and journal balance invariants for the recovered snapshot; do not initiate settlement, refund, transfer, or payout operations.
- [ ] Verify RLS is enabled on exposed user-data tables and inspect policies for the expected ownership boundaries.
- [ ] Run the repository's local regression suite against a disposable local database as a code check; do not point destructive test commands at the hosted drill database.
- [ ] Verify custom database roles and reset their passwords where required. Supabase daily backups do not include custom-role passwords.

### 4. Restore the non-database dependencies

A successful database restore alone is not a complete application recovery.

- [ ] Restore Storage objects from the separately maintained object backup or approved source. Compare bucket names, object counts, and sampled object checksums/metadata. Confirm private buckets remain private.
- [ ] Reconfigure Auth providers, OAuth secrets, redirect URLs, SMTP, and allowed origins for the isolated destination.
- [ ] Re-deploy the exact reviewed Edge Function versions and set destination-specific secrets through the Supabase Dashboard/approved secret manager.
- [ ] Recreate only the necessary webhooks, cron jobs, publications, and external integrations. Keep money-moving and destructive scheduled functions disabled.
- [ ] Confirm the frontend uses only the isolated project's URL and publishable/anon key. Never put service-role credentials in browser variables.
- [ ] Confirm Paystack is in test mode or completely disconnected. No live payment, transfer, refund, or payout call is permitted during this drill.

### 5. Application-level acceptance

Use test identities and non-production integrations only.

- [ ] Sign up/sign in with a test student account; verify profile and institution flows.
- [ ] Confirm two separate test users cannot read or mutate each other's private records.
- [ ] Exercise listing discovery and a synthetic transaction through the non-money-moving stages.
- [ ] Verify transaction state, escrow/journal read paths, and dispute history are internally consistent without releasing funds.
- [ ] Verify chat history and read receipts are scoped to the correct participants/transaction.
- [ ] Verify services booking and gear-rental records are present and readable under their intended policies.
- [ ] Verify Storage signed URLs and private-object access controls.
- [ ] Verify critical Edge Functions return expected health/authorization responses without invoking external payment side effects.
- [ ] Verify logs contain no leaked secrets or unexpected outbound requests.

### 6. Closeout and evidence

Record:

- Source backup/PITR timestamp and destination project reference.
- Restore start/end UTC timestamps, measured RTO, and observed RPO.
- Database, Storage, Auth, Edge Function, and application acceptance results.
- Row-count/checksum comparison method and any expected exclusions.
- Failed checks, impact, remediation owner, and retest date.
- Operator and independent reviewer sign-off.

A drill is **PASS** only when all critical database, Storage, Auth, RLS, and application acceptance checks pass, the measured RPO/RTO meet the agreed objectives, and the reviewer signs off. Partial recovery is **FAIL / PARTIAL**, never a pass.

After evidence is secured, remove the isolated project and its copied data according to the approved retention process. Confirm deletion with the reviewer. Do not delete the source project or source backup as part of cleanup.

## Failure handling

- If restore fails, preserve provider error details and the source backup; do not retry by overwriting production.
- If schema succeeds but Storage objects are missing, classify the drill as failed until object recovery is proven.
- If Auth, custom roles, secrets, functions, or integrations are missing, restore/reconfigure them explicitly and repeat the dependent checks.
- If financial data invariants fail, stop. Do not repair ledger rows manually during the drill; escalate to the financial-operations recovery owner.
- If any secret is exposed in logs or artifacts, stop the drill and follow the credential-rotation incident procedure.

## Official references

- [Supabase Database Backups](https://supabase.com/docs/guides/platform/backups)
- [Supabase CLI: db dump](https://supabase.com/docs/reference/cli/supabase-db-dump)
- [Supabase restore to a new project](https://supabase.com/docs/guides/platform/restore-to-a-new-project)

## Evidence status

- Runbook authored: 2026-12-17.
- Actual backup restore performed: **NO — pending authorized staging/drill project access**.
- Production readiness status: **backup recoverability remains runtime-pending until a complete drill passes**.

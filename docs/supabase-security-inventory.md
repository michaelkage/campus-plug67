# Supabase security inventory

This inventory records the security-sensitive Supabase surfaces verified from the repository. It is intentionally limited to names and call paths; no credentials or secret values are stored here.

## User-callable / authenticated RPCs reviewed

| RPC | Repository caller | Trust boundary | Required authorization posture |
|---|---|---|---|
| `transfer_plug_credit` | `src/components/wallet/WalletDashboard.tsx` | Authenticated browser → RPC | Function derives sender from `auth.uid()`, rejects self-transfer/non-positive amounts, locks both accounts, checks balance, and writes an atomic ledger pair. |
| `process_escrow_action` | `supabase/functions/release-escrow/index.ts` and authenticated escrow UI path | Browser or trusted Edge worker → RPC | Buyer/seller identity is derived from JWT; transaction participant check and action/state checks are enforced in the function. Worker-only actions require service role. |
| `activate_duress` | Duress/safety client flow | Authenticated browser → RPC | Must require `auth.uid()` and operate only on the caller's safety state. |
| `set_duress_code` | Duress/safety client flow | Authenticated browser → RPC | Must bind the change to `auth.uid()`; never accept an arbitrary target user as authority. |
| `create_session_handoff` | Session-handoff flow | Authenticated client → RPC | Must bind creation to the authenticated user and use one-time/expiring handoff state. |
| `consume_session_handoff` | `supabase/functions/session-handoff/index.ts` | Trusted Edge worker → RPC | Token is consumed server-side and must be one-time/expiring. |
| `record_safe_arrival_v2` | `supabase/functions/safe-arrival/index.ts` | Authenticated Edge request → RPC | Edge function validates identity, role, transaction id, and finite/range-bounded coordinates before calling the RPC. |
| `increment_spoof_flag` | `src/lib/gpsSpoof.ts` | Authenticated client → RPC | Counter must be bound to the authenticated user; client telemetry must not grant arbitrary-user mutation authority. |
| `provision_my_emergency_tokens` | `src/lib/security.ts`, `src/contexts/AuthContext.tsx` | Authenticated browser → RPC | Wrapper derives the user from `auth.uid()`; arbitrary-user provisioning function is service-role-only. |
| `get_price_floor` | `src/lib/security.ts` | Authenticated client → RPC | Read-only pricing lookup; no mutation authority. |
| `get_price_suggestion` | `src/pages/Marketplace.jsx` | Authenticated client → RPC | Read-only pricing suggestion. |
| `get_market_intelligence` | `src/components/ui/MarketPulse.jsx` | Authenticated client → RPC | Read-only market data. |

## Server-authoritative Edge Function RPCs

| RPC | Caller | Reason it remains server-side |
|---|---|---|
| `process_paystack_success` | `supabase/functions/paystack-webhook/index.ts` | Payment verification/idempotency and transaction state mutation. |
| `credit_wallet_funding_for_user` | `supabase/functions/fund-wallet/index.ts` | Financial crediting occurs only after provider verification. |
| `resolve_dispute_verdict` | `supabase/functions/process-dispute/index.ts` | Dispute settlement mutates escrow/financial state. |
| `cleanup_phase2_17_data` | `supabase/functions/maintenance-cleanup/index.ts` | Scheduled maintenance. |
| `cleanup_stale_idempotency_keys` | `supabase/functions/maintenance-cleanup/index.ts` | Scheduled maintenance. |
| `update_streak` | `supabase/functions/process-growth-events/index.ts` | Server-mediated growth state update. |
| `check_device_ban` | `supabase/functions/security-gate/index.ts` | Security decision using server-side fingerprint context. |
| `consume_rate_limit` | `supabase/functions/_shared/rateLimit.ts` | Shared server-side rate-limit state. |

## Privileged RPC access boundary (2026-11-03)

The production audit found that several worker-only functions had drifted back to
browser execution grants. Migration
`20261103133000_restrict_security_definer_rpc_access.sql` restores the intended
boundaries:

- `atomic_pool_join`, `consume_session_handoff`, `expire_flash_deals`,
  `increment_view_count`, `update_streak`, and `update_juror_accuracy`
  are service-role-only. Their callers are trusted Edge Functions.
- `check_ghost_refund` requires the authenticated buyer and returns no
  eligibility to the seller. `check_priority_relist_v2` requires the
  authenticated seller and returns no eligibility to the buyer. Both are
  `SECURITY INVOKER` with an empty search path, so transaction RLS remains active.
- Legacy functions with no repository callers are unavailable to API roles:
  `assign_jurors`, `delete_user_data`, `export_user_data`,
  `search_users_by_department`, and the legacy
  `check_priority_relist`.
- `scan_listing_trust` remains an internal trigger helper. The
  `on_listing_change` SECURITY DEFINER trigger invokes it as its owner.
  `reconcile_student_escrow` is not attached to a production trigger and is
  not exposed to API roles.
- SECURITY DEFINER trigger-return functions have direct client EXECUTE
  revoked. This includes `public.credit_seller_earnings_after_external_payout()`
  (migration `20261227134459`) and `public.guard_listing_lifecycle()`
  (migration `20261227134749`). Live catalog checks confirm both functions are
  owner-only (`postgres`); their payout and listing lifecycle triggers remain
  enabled. The listing guard's unused `service_role` grant was also removed.
  Existing triggers remain installed; PostgreSQL requires EXECUTE when creating
  a trigger, while the trigger itself executes as part of the triggering statement.

Production verification shows the three PostGIS `ST_EstimatedExtent` overloads
still retain PUBLIC EXECUTE. They are owned by `supabase_admin`; the application
migration's revoke attempt did not change those ACLs. Treat this as unresolved
and use the Supabase Support-assisted PostGIS remediation path.

## Private profile boundary (2026-11-03)

Migration `20261224183000_profile_public_private_boundary.sql` removes the
`Profiles viewable by all` policy and replaces it with an authenticated
owner-only SELECT policy on `public.profiles`. Browser roles no longer have
direct access to another user's full profile row. The `anon` role has no
direct table privileges; `authenticated` retains only SELECT, INSERT, and
UPDATE, constrained by the existing owner policies. Trusted Edge Functions
and the `auth.users` profile-creation trigger retain their privileged access.

Public-facing surfaces use `public.public_profiles`, an explicit
security-barrier view containing only public card fields. It is deliberately
owner-backed (`security_invoker = false`) so it can expose that narrow
projection while the underlying table remains owner-only. It excludes email,
matriculation identifiers, wallet balances, duress credential hashes, device
telemetry, admin/moderation flags, and private settings.

The old `public_profile_stats` view is no longer directly readable by browser
roles. Public aggregate statistics remain available through the restricted
`get_public_profile_stats` RPC. Chat, leaderboard, public profile, and
referral surfaces read the safe projection. Passkey login resolves an email
through the server-side `passkey-auth` Edge Function rather than querying
`profiles` from the browser.

## Affected tables / access intent

The following application tables were explicitly hardened with RLS and role-appropriate policies in prior migrations:

- `scheduled_jobs` — service-only system data
- `global_sku_catalog` — public catalog reads
- `buyer_broadcast_demands` — authenticated owner access
- `gear_rentals` — rental participants
- `escrow_transactions` — transaction participants
- `wallets` — wallet owner access
- `referrals` — referral participants
- `campus_locations` — public location reads
- `class_alerts` — public class-alert reads
- `academic_resources` — public reads plus authenticated uploads
- `processed_webhooks` — server-authoritative payment idempotency
- `chat_scan_logs` — service inserts; message parties may read their own records
- `audit_logs` — server-authoritative writes

`spatial_ref_sys` is deliberately excluded from application RLS migrations because it is owned and managed by PostGIS.

## PostGIS API surface

The application retains PostGIS because spatial functionality is used. Migration `049_postgis_api_hardening.sql` attempts to revoke direct `EXECUTE`
for the three known `ST_EstimatedExtent` overloads, but production verification
shows the extension-owned ACLs still grant PUBLIC EXECUTE. The extension itself
is not removed or moved; a supported PostGIS relocation/remediation is still
required to close this finding without damaging spatial columns.

## Client-secret boundary

Browser code must use only the public Supabase client configuration. Service-role credentials belong exclusively to Edge/server execution. Repository regression checks reject common committed-secret patterns and CI also runs Gitleaks.

## Remaining platform configuration

Supabase Auth **Leaked Password Protection** must be enabled in the Supabase dashboard/project Auth settings. This cannot safely be configured by committing a secret or dashboard credential to the repository.

## Advisor findings that require production statistics rather than automatic deletion

Unused and overlapping indexes/policies should be reviewed using production query statistics and actual policy semantics. This repository deliberately does not auto-delete approximately 117 unused indexes or approximately 113 overlapping permissive policies because doing so without workload evidence can break low-traffic features, foreign-key enforcement performance, scheduled jobs, or security behavior.

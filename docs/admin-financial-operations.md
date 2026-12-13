# Admin financial operations workbench

## Purpose

The Admin Console's Financial ops tab is a read-only reconciliation workbench. It surfaces exceptions from the existing Paystack event history, transaction refund state, compatibility financial ledger and immutable double-entry journal.

It currently reports:

- Refund attention: refunds marked failed/needs-attention, plus pending or processing refunds older than 15 minutes.
- Failed payment/webhook events.
- Missing journal postings: verified Paystack funding, escrow release, processed refunds, and successful/reversed seller payouts without their expected journal entries.
- Legacy PlugCredit ledger entries missing their matching financial journal mirror.
- Trial-balance imbalances, if any.
- Existing disputed transaction counts for operational context.

The queues are capped at 30 rows by default and the RPC accepts a bounded limit from 1 to 100. The page refreshes automatically every 60 seconds while the tab is open.

## Safety boundary

**Read-only by design.** The snapshot RPC checks `is_platform_admin()` on the server and returns only bounded operational rows. The UI can open the existing transaction timeline for investigation, but it does not retry refunds, does not initiate payouts, does not release escrow, and does not write ledger entries.

This is deliberate. A displayed failure is not proof that a provider operation is safe to repeat. Retry and payout controls must be backed by explicit idempotent server workflows, provider status reconciliation, and audited operator authorization before being exposed.

## Deployment

The migration `20261126140000_admin_financial_operations_snapshot.sql` and frontend change are repository work only. No migration has been applied and no deployment has occurred.

After the stacked PR is reviewed and explicitly approved for rollout:

1. Apply the migration in the normal reviewed migration sequence.
2. Deploy the frontend containing the Financial ops tab.
3. Confirm an ordinary authenticated user is denied by the RPC while a platform admin can load the bounded queues.
4. Reconcile sample rows against the provider event ledger and financial journal using the read-only audit SQL before using the panel operationally.
5. Monitor query latency and keep the queue limit bounded.

The first release intentionally excludes direct refund retry, seller payout execution, manual journal posting, and dispute settlement. Those require dedicated, separately reviewed mutation workflows.

**Post-release Paystack refund boundary:** A released/completed Paystack transaction may enter the refund flow only while the seller payout is still `approved_for_settlement` or has conclusively failed/reversed. The database claim locks the transaction row and rejects any successful, processing, pending or `needs_attention` transfer attempt; this serializes refund claims against the payout worker. The refund claim is persisted before the Paystack request, and a dedicated service-role finalizer cancels escrow only after that claim exists. Inventory remains unavailable until Paystack confirms the refund as processed. A seller payout marked `paid` is still blocked: its provider transfer must first be authoritatively reversed, which compensates the payout journal and restores the seller payable. Campus Wallet post-release refunds remain on the dispute-settlement path. No manual provider refund may bypass these guards.


## Seller payout reconciliation

The workbench also reads the Paystack seller-transfer subledger:

- **Payouts needing attention** includes current failed, blocked, rejected, abandoned, reversed and `needs_attention` attempts, excluding attempts superseded by a newer attempt.
- **Stale payout attempts** flags `processing` or `pending` transfers with no update for more than 15 minutes. This is an investigation signal, not proof that Paystack did not create the transfer.
- **Manual payout recovery audit** is the append-only operator recovery audit and shows the immutable operator identity, exact provider reference, provider HTTP 404 status and support note from the separate authenticated recovery workflow.
- **Missing journal postings** includes successful seller transfers and reversals that lack their corresponding idempotent journal event.

The console is intentionally read-only. It does not retry a transfer, mark a payout paid, confirm a provider 404, or edit the financial journal. Support must use the separately authenticated, audited recovery endpoint after independently checking the Paystack dashboard. A stale or failed API response alone never authorizes a new transfer reference.
## Authenticated operator recovery

The Financial ops tab exposes an operator recovery form for payout attempts in `needs_attention` only. It calls `resolve-paystack-payout-attention` with the signed-in platform-admin session; the browser never writes payout, wallet, escrow or ledger tables.

Before submission, the operator records a 20-500 character note and attests that the exact reference was checked in the matching Paystack Dashboard environment. The Edge Function independently verifies the operator session and platform-admin permission, retrieves the persisted recipient snapshot, and checks the provider reference, amount, NGN currency and recipient.

If Paystack returns a real transfer, the function immediately records the provider status and operator audit together through `record_paystack_transfer_with_operator_audit`; verified success, pending, failed and reversed states are not delayed by the absence-recovery cool-off. If Paystack returns HTTP 404, the operator must independently check the matching dashboard/environment and explicitly attest that no transfer exists. Only this not-created path is subject to the 30-minute age gate, absence of provider transfer identifiers, released transaction state, no refund/dispute conflict and no competing active transfer.

A provider mismatch remains in manual review. A 404 is not sufficient by itself: the dashboard attestation and all database guards must also pass. Never use this form to bypass OTP or create a transfer manually.
### Provider reconciliation audit

Every operator-initiated provider verification now writes its payout transition and audit evidence atomically through `record_paystack_transfer_with_operator_audit`. The immutable audit records distinguish `provider_status_reconciled` from `provider_mismatch_reviewed`, retaining the verified operator, exact payout reference, provider HTTP status, provider status, transfer code/ID, approved amount/currency and operator note.

A provider mismatch remains in `needs_attention`; it is never treated as a successful payout. The 404/manual-not-created path remains a separate `confirmed_not_created` action and still requires the dashboard attestation, minimum age and server-side payout/refund/dispute checks.

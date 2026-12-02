import fs from 'node:fs';
const migration = fs.readFileSync('supabase/migrations/20261121130000_block_refund_during_inflight_payout.sql','utf8');
for (const invariant of [
  "v_tx.payout_status IN ('processing','needs_attention')",
  'reconcile the Paystack transfer before refunding',
  "v_tx.refund_status IN ('pending','processing','needs-attention','processed')",
  'FOR UPDATE',
  'refund_request_reference',
  "v_tx.status NOT IN ('locked','meetup_initiated','release_requested','disputed','released','completed')",
  "v_tx.status = 'cancelled'",
  "v_tx.refund_status IN ('failed','pending','processing','needs-attention','processed')",
  'GRANT EXECUTE ON FUNCTION public.claim_paystack_refund(uuid) TO service_role',
]) {
  if (!migration.includes(invariant)) throw new Error(`Refund/payout serialization missing invariant: ${invariant}`);
}
const databaseTest = fs.readFileSync('supabase/tests/paystack_refund_lifecycle.test.sql','utf8');
for (const invariant of [
  'A refund can be initiated after escrow release and seller payout',
  'A new refund claim is blocked while the seller bank payout is in flight',
  'SELECT plan(29)',
]) {
  if (!databaseTest.includes(invariant)) throw new Error(`Refund/payout SQL coverage missing invariant: ${invariant}`);
}

const cursorMigration = fs.readFileSync('supabase/migrations/20261202160000_add_refund_reconciliation_cursor.sql','utf8');
const reconciler = fs.readFileSync('supabase/functions/reconcile-paystack-refunds/index.ts','utf8');
for (const invariant of [
  'refund_last_reconciled_at timestamptz',
  'transactions_refund_reconciliation_cursor_idx',
]) {
  if (!cursorMigration.includes(invariant)) throw new Error(`Refund reconciliation cursor migration missing invariant: ${invariant}`);
}
for (const invariant of [
  '.order("refund_last_reconciled_at", { ascending: true, nullsFirst: true })',
  '.update({ refund_last_reconciled_at: new Date().toISOString() })',
]) {
  if (!reconciler.includes(invariant)) throw new Error(`Refund reconciliation rotation missing invariant: ${invariant}`);
}

console.log('Refund/payout serialization regression checks passed.');

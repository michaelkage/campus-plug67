import fs from 'node:fs';
const migration = fs.readFileSync('supabase/migrations/20261121130000_block_refund_during_inflight_payout.sql','utf8');
for (const invariant of [
  "v_tx.payout_status IN ('processing','needs_attention')",
  'reconcile the Paystack transfer before refunding',
  "v_tx.refund_status IN ('pending','processing','needs-attention','processed')",
  'FOR UPDATE',
  'refund_request_reference',
  "v_tx.status = 'cancelled'",
  "v_tx.refund_status IN ('failed','pending','processing','needs-attention','processed')",
  'GRANT EXECUTE ON FUNCTION public.claim_paystack_refund(uuid) TO service_role',
]) {
  if (!migration.includes(invariant)) throw new Error(`Refund/payout serialization missing invariant: ${invariant}`);
}
const databaseTest = fs.readFileSync('supabase/tests/paystack_refund_lifecycle.test.sql','utf8');
for (const invariant of [
  'A new refund claim is blocked while the seller bank payout is in flight',
  "30000,'release_requested','paystack','refund-fixture-reference-3',true,'processing'",
  'SELECT plan(29)',
]) {
  if (!databaseTest.includes(invariant)) throw new Error(`Refund/payout SQL coverage missing invariant: ${invariant}`);
}

const postReleaseRefundMigration = fs.readFileSync('supabase/migrations/20261202163000_block_unsafe_post_release_paystack_refunds.sql','utf8');
for (const invariant of [
  "v_tx.status NOT IN ('locked','meetup_initiated','release_requested','disputed')",
  'Post-release refunds are disabled until seller payout reversal and journal compensation are supported',
  'REVOKE ALL ON FUNCTION public.claim_paystack_refund(uuid) FROM PUBLIC, anon, authenticated',
  'GRANT EXECUTE ON FUNCTION public.claim_paystack_refund(uuid) TO service_role',
]) {
  if (!postReleaseRefundMigration.includes(invariant)) {
    throw new Error(`Unsafe post-release refund guard missing invariant: ${invariant}`);
  }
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
  '.order("id", { ascending: true })',
  '.update({ refund_last_reconciled_at: new Date().toISOString() })',
  'finally {',
]) {
  if (!reconciler.includes(invariant)) throw new Error(`Refund reconciliation rotation missing invariant: ${invariant}`);
}
const finallyBlock = reconciler.slice(reconciler.indexOf('    } finally {'));
const cursorUpdate = finallyBlock.indexOf('.update({ refund_last_reconciled_at: new Date().toISOString() })');
if (cursorUpdate < 0 || finallyBlock.indexOf('    }\n  }\n\n  return jsonResponse') < cursorUpdate) {
  throw new Error('Refund reconciliation cursor must advance in finally for every inspected row, including early continue paths');
}


const refundEndpoint = fs.readFileSync('supabase/functions/admin-refund-escrow/index.ts','utf8');
if (!refundEndpoint.includes('tx.status === "released" || tx.status === "completed"') ||
    !refundEndpoint.includes('POST_RELEASE_REFUND_UNSUPPORTED') ||
    !refundEndpoint.includes('["locked","meetup_initiated","release_requested","disputed"]')) {
  throw new Error('Admin refund endpoint must block unsupported post-release refunds before calling Paystack');
}
const postReleaseGuardIndex = refundEndpoint.indexOf('if (tx.status === "released" || tx.status === "completed")');
const refundClaimIndex = refundEndpoint.indexOf('admin.rpc("claim_paystack_refund"');
const refundProviderCallIndex = refundEndpoint.indexOf('paystackRequest<PaystackRefund>(secret, "/refund"');
if (postReleaseGuardIndex < 0 || refundClaimIndex < postReleaseGuardIndex ||
    refundProviderCallIndex < postReleaseGuardIndex) {
  throw new Error('Post-release guard must execute before both refund claim and Paystack provider request');
}
for (const invariant of [
  'Post-release refund cannot create a provider refund before seller payout reversal is supported',
  'Blocked post-release refund leaves provider and local refund state untouched',
]) {
  if (!databaseTest.includes(invariant)) {
    throw new Error(`Post-release refund SQL coverage missing invariant: ${invariant}`);
  }
}
const e2eWorkflow = fs.readFileSync('.github/workflows/e2e.yml','utf8');
if (!e2eWorkflow.includes('APP_URL=http://127.0.0.1:4173')) {
  throw new Error('Browser E2E must allow the Playwright preview origin through security-gate CORS');
}

console.log('Refund/payout serialization regression checks passed.');

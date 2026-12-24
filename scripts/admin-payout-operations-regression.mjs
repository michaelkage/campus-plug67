import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = file => fs.readFileSync(path.join(root, file), 'utf8')
const audit = read('supabase/migrations/20261126131000_audit_paystack_payout_manual_recovery.sql')
const snapshot = read('supabase/migrations/20261126140000_admin_financial_operations_snapshot.sql')
const edge = read('supabase/functions/resolve-paystack-payout-attention/index.ts')
const panel = read('src/components/admin/PayoutRecoveryPanel.jsx')
const admin = read('src/pages/AdminConsole.jsx')
const config = read('supabase/config.toml')
const docs = read('docs/payments/PAYSTACK_SELLER_PAYOUT_OPERATIONS.md')
const packageJson = JSON.parse(read('package.json'))

for (const invariant of [
  'seller_payout_operator_audit',
  "action IN ('confirmed_not_created')",
  'provider_http_status integer NOT NULL CHECK (provider_http_status = 404)',
  'BEFORE UPDATE OR DELETE ON public.seller_payout_operator_audit',
  'p_operator_id uuid',
  "v_tx.payout_status IS DISTINCT FROM 'needs_attention'",
  'FOR UPDATE',
  'GRANT EXECUTE ON FUNCTION public.confirm_paystack_transfer_not_created(text,text,uuid)',
]) assert.ok(audit.includes(invariant), `Operator audit migration missing: ${invariant}`)

for (const invariant of [
  "'payout_attention'",
  "'stale_payouts'",
  "'payout_operator_audit'",
  'public.seller_payout_transfers',
]) assert.ok(snapshot.includes(invariant), `Financial operations snapshot missing: ${invariant}`)

for (const invariant of [
  'admin.auth.getUser(bearer)',
  'operatorClient.rpc("is_platform_admin")',
  '/transfer/verify/',
  'Number.isSafeInteger(amount)',
  'recipientCode(data.recipient)',
  'confirm_not_created',
  'confirm_paystack_transfer_not_created',
  'response.status !== 404',
]) assert.ok(edge.includes(invariant), `Payout recovery endpoint missing: ${invariant}`)
assert.ok(!edge.includes('"/transfer"'), 'Recovery endpoint must never create a transfer')
assert.ok(!edge.includes('body?.operator_id'), 'Operator identity must never come from client data')

for (const invariant of [
  "resolve-paystack-payout-attention",
  "confirm_not_created",
  "payout_attention",
  "payout_operator_audit",
  "I independently checked this exact reference",
  "20 and 500 characters",
]) assert.ok(panel.includes(invariant), `Payout recovery UI missing: ${invariant}`)
assert.ok(admin.includes('PayoutRecoveryPanel'))
assert.ok(admin.includes('financialOps'))
assert.ok(config.includes('[functions.resolve-paystack-payout-attention]'))
assert.ok(docs.includes('resolve-paystack-payout-attention'))
assert.ok(packageJson.scripts['test:platform-integrity'].includes('scripts/admin-payout-operations-regression.mjs'))

console.log('Admin payout recovery and operator audit regression checks passed.')

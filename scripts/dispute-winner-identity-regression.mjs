import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = file => fs.readFileSync(path.join(root, file), 'utf8')
const migration = read('supabase/migrations/20261224174500_fix_dispute_winner_identity.sql')
const edge = read('supabase/functions/process-dispute/index.ts')

const openStart = migration.indexOf('CREATE OR REPLACE FUNCTION public.open_escrow_dispute_case')
const resolverStart = migration.indexOf('CREATE OR REPLACE FUNCTION public.resolve_dispute_verdict')
const resolverEnd = migration.indexOf('REVOKE ALL ON FUNCTION public.resolve_dispute_verdict', resolverStart)
assert.ok(openStart >= 0 && resolverStart > openStart && resolverEnd > resolverStart)

const openCase = migration.slice(openStart, resolverStart)
const insertColumns = openCase.match(/INSERT INTO public\.jury_cases\s*\(([^)]*)\)/i)?.[1] ?? ''
assert.ok(insertColumns.length > 0, 'Dispute creation must insert explicit case columns')
assert.ok(!/\bhigh_value\b/i.test(insertColumns), 'Generated high_value must not be inserted explicitly')
assert.ok(!/\brequired_votes\b/i.test(insertColumns), 'Generated required_votes must not be inserted explicitly')

const resolver = migration.slice(resolverStart, resolverEnd)
for (const invariant of [
  "p_verdict IS NULL OR p_verdict NOT IN ('claimant', 'respondent')",
  'v_winner_id := CASE',
  'WHEN p_verdict = \'claimant\' THEN v_case.claimant_id',
  'ELSE v_case.respondent_id',
  'v_buyer_won := v_winner_id = v_tx.buyer_id',
  'IF v_buyer_won THEN',
  "payout_status = 'not_applicable'",
  "v_payout_status := 'paid'",
  "v_payout_status := 'approved_for_settlement'",
  "'winner_id', v_winner_id",
  "'winner_role', CASE WHEN v_buyer_won THEN 'buyer' ELSE 'seller' END",
]) assert.ok(resolver.includes(invariant), `Dispute winner settlement invariant missing: ${invariant}`)

const executeStart = edge.indexOf('async function executeVerdict(')
const executeEnd = edge.indexOf('\nasync function rewardJuror', executeStart)
assert.ok(executeStart >= 0 && executeEnd > executeStart)
const execute = edge.slice(executeStart, executeEnd)
assert.ok(execute.includes('const winnerId = verdict === "claimant" ? juryCase.claimant_id : juryCase.respondent_id'))
assert.ok(execute.includes('if (winnerId === tx.buyer_id'))
assert.ok(execute.includes('winnerMessage'))
assert.ok(!execute.includes('if (verdict === "claimant")'), 'Refunds must follow actual buyer identity, not claimant label')

console.log('Dispute winner identity and generated-column regression checks passed.')

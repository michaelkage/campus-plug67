import fs from 'node:fs'
import assert from 'node:assert/strict'

const read = path => fs.readFileSync(new URL(path, import.meta.url), 'utf8')
const migration = read('../supabase/migrations/20261123150000_harden_seller_listing_inventory_controls.sql')
const panel = read('../src/features/marketplace/SellerInventoryPanel.jsx')
const types = read('../src/types/database.ts')

assert.match(migration, /auth\.role\(\)\s*=\s*'service_role'/, 'Service-side settlement must retain authority over listing status')
assert.match(migration, /auth\.uid\(\) = OLD\.seller_id/, 'Seller self-service path must be scoped to the authenticated listing owner')
assert.match(migration, /OLD\.status\s*=\s*'active'\s+AND\s+NEW\.status\s*=\s*'deleted'/, 'Seller archive transition must be explicit')
assert.match(migration, /OLD\.status\s+IN\s+\('deleted','removed'\)\s+AND\s+NEW\.status\s*=\s*'active'/, 'Archived listing restoration must include legacy removed rows')
assert.match(migration, /Listing status is managed by the transaction system/, 'Seller must not mark an item reserved, sold or pending')
assert.match(migration, /status IN \('pending','locked','meetup_initiated','release_requested','disputed'\)/, 'Archive and restore must reject active transactions')
assert.match(migration, /OLD\.status\s*=\s*'reserved'/, 'Reserved inventory must remain locked')
assert.ok(migration.includes("OLD.status = 'reserved' AND NEW.status = 'active'") && migration.includes("h.status = 'refunded'"), 'Buyer refunds must restore reserved listings only after the hold is refunded')
assert.match(migration, /current_setting\('app\.escrow_transition', true\)/, 'Trusted escrow RPCs must retain the explicit transition bypass')
assert.match(migration, /OLD\.status\s*=\s*'sold'/, 'Sold inventory must remain immutable')
for (const field of ['metadata_verified','exif_flagged','floor_override','emergency_token_id','is_flash_deal','flash_expires_at','views','view_count','viewer_count','avg_days_to_sell','share_count','plugpay_protected','visibility_score','trust_score','negotiation_count','is_trending','global_sku_id','verification_source_device','mobile_verification_required','mobile_verification_requested_at','mobile_verification_completed_at']) {
  assert.match(migration, new RegExp('NEW\\.' + field + '\\s+IS\\s+DISTINCT\\s+FROM\\s+OLD\\.' + field), `Client must not forge system-managed field ${field}`)
}
assert.match(panel, /\.eq\('seller_id', sellerId\)/, 'Inventory reads and writes must be scoped to the seller')
assert.match(panel, /\.eq\('status', fromStatus\)/, 'Inventory status updates must be compare-and-set operations')
assert.match(panel, /toStatus: 'deleted'/, 'Seller panel must archive using the guarded status transition')
assert.match(types, /'removed' \| 'deleted'/, 'Database types must represent both archived status values')

console.log('Seller listing inventory regression checks passed.')

import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = file => fs.readFileSync(path.join(root, file), 'utf8')
const migration = read('supabase/migrations/20261224183000_profile_public_private_boundary.sql')
const publicUsernameMigration = read('supabase/migrations/20261224203000_add_username_to_public_profile_projection.sql')
const profile = read('src/pages/Profile.jsx')
const chat = read('src/pages/Chat.jsx')
const leaderboard = read('src/pages/Leaderboard.jsx')
const marketplaceChat = read('src/components/chat/MarketplaceChat.tsx')
const referral = read('src/components/ui/Referral.tsx')
const passkeys = read('src/lib/passkeys.ts')
const passkeyAuth = read('supabase/functions/passkey-auth/index.ts')
const database = read('src/types/database.ts')

for (const invariant of [
  'CREATE OR REPLACE VIEW public.public_profiles',
  'security_barrier = true',
  'security_invoker = false',
  'REVOKE ALL ON TABLE public.profiles FROM PUBLIC, anon, authenticated',
  'GRANT SELECT ON TABLE public.public_profiles TO anon, authenticated',
  'CREATE POLICY "Users view own profile"',
  'matric_number',
  'balance',
  'duress_code_hash',
  'is_admin',
  'collusion_flag',
]) assert.ok(migration.includes(invariant), `Profile boundary migration missing: ${invariant}`)

assert.ok(profile.includes("const source = viewingOwn ? 'profiles' : 'public_profiles'"))
assert.ok(chat.includes(".from('public_profiles')"))
assert.ok(leaderboard.includes(".from('public_profiles')"))
assert.ok(marketplaceChat.includes("Views']['public_profiles']['Row']"))
assert.ok(marketplaceChat.includes(".from('public_profiles')"))
assert.ok(referral.includes("supabase.from('public_profiles')"))

assert.ok(!passkeys.includes(".from('profiles')"), 'Browser passkey sign-in must not enumerate private profile rows')
assert.ok(passkeys.includes("userEmail: email.trim().toLowerCase()"))
assert.ok(passkeyAuth.includes('const normalizedEmail=typeof userEmail'))
assert.ok(passkeyAuth.includes('admin.from("profiles").select("id").eq("email",normalizedEmail)'))
assert.ok(passkeyAuth.includes('userId:resolvedUserId'))
assert.ok(passkeyAuth.includes('const RP_ID="michaelkage.github.io"'))
assert.ok(passkeyAuth.includes('const ORIGIN="https://michaelkage.github.io"'))
assert.ok(database.includes('Views: {'))
assert.ok(database.includes('public_profiles:'))
assert.ok(publicUsernameMigration.includes('p.username'))
const publicViewType = database.slice(database.indexOf('public_profiles:'), database.indexOf('Relationships: []', database.indexOf('public_profiles:')))
assert.ok(publicViewType.includes('username: string'))
console.log('Private profile access and public projection regression checks passed.')

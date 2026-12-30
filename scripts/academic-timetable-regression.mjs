import assert from 'node:assert/strict'
import fs from 'node:fs'

const read = path => fs.readFileSync(new URL(path, import.meta.url), 'utf8')
const migration = read('../supabase/migrations/20261225130000_academic_timetable_ingestion.sql')
const batchMigration = read('../supabase/migrations/20261227110922_academic_timetable_atomic_batch_publishing.sql')
const parser = read('../src/lib/academicMessageParser.ts')
const parserTests = read('../src/lib/academicMessageParser.test.ts')
const page = read('../src/pages/Timetable.tsx')
const app = read('../src/App.tsx')
const nav = read('../src/components/layout/BottomNav.jsx')
const topNav = read('../src/components/layout/TopNav.jsx')
const workflow = read('../.github/workflows/academic-timetable-publish.yml')
const readme = read('../README.md')
const rlsTest = read('../supabase/tests/academic_timetable_rls.test.sql')
const adminRegistryMigration = read('../supabase/migrations/20261230230000_academic_timetable_admin_registry.sql')

for (const value of ['public.is_platform_admin()', 'Admins read academic update evidence', 'Admins insert academic timetable sessions', 'Admins update academic timetable sessions']) assert.ok(adminRegistryMigration.includes(value), `Academic timetable admin registry migration missing: ${value}`)
assert.ok(!adminRegistryMigration.includes('app_metadata'), 'Academic timetable moderation must not trust JWT role metadata')

for (const value of [
  'academic_class_sessions',
  'academic_class_update_evidence',
  'enable row level security',
  'revoke all on table public.academic_class_sessions from public, anon, authenticated',
  'revoke all on table public.academic_class_update_evidence from public, anon, authenticated',
  'grant select, insert, update on public.academic_class_sessions to authenticated',
  'grant select, insert on public.academic_class_update_evidence to authenticated',
  'Students read university timetable',
  'lower(btrim(university))',
  'Admins read academic update evidence',
  'Platform admin access required',
  'security invoker',
  "set search_path = ''",
  'security definer',
  'Admins insert academic timetable sessions',
  'Admins update academic timetable sessions',
  'app_private.notify_academic_class_session_change',
  'save_academic_class_session',
  'grant execute on function public.save_academic_class_session(jsonb, text, text) to authenticated, service_role',
  'attendance_required',
  'attendance_url',
  'drive_url',
  'verification_status',
  'notify_academic_class_session_change',
  "'class_alert'",
]) assert.ok(migration.toLowerCase().includes(value.toLowerCase()), `Academic timetable migration missing invariant: ${value}`)

for (const value of [
  'academic_class_sessions',
  'save_academic_class_session',
  'Attendance required',
  'Open Drive',
  'attendance_notes',
  'sourceMessage',
  'isAdmin',
  'provisional',
  'confirmed',
  'copyWorkflowPayload',
  'navigator.clipboard.writeText',
  'Copy workflow JSON',
  'save_academic_class_sessions_batch',
  'Review batch',
  'Publish all',
]) assert.ok(page.includes(value), `Timetable UI missing invariant: ${value}`)

assert.ok(app.includes("path=\"timetable\" element={<Timetable/>}"), 'Timetable must be mounted under the authenticated application layout')
assert.ok(nav.includes("to: '/timetable'"), 'Timetable must be reachable from mobile navigation')
assert.ok(topNav.includes("'/timetable','Timetable',CalendarDays"), 'Timetable must be reachable from desktop navigation')

for (const value of [
  'workflow_dispatch:',
  'SUPABASE_URL',
  'SUPABASE_SERVICE_ROLE_KEY',
  'save_academic_class_sessions_batch',
  'between 1 and 30 class sessions',
  'source_message',
  'http:',
  'https:',
]) assert.ok(workflow.includes(value), `Timetable publisher workflow missing invariant: ${value}`)

for (const value of ['save_academic_class_sessions_batch', 'security invoker', 'jsonb_array_length', 'between 1 and 30', 'save_academic_class_session']) assert.ok(batchMigration.toLowerCase().includes(value.toLowerCase()), `Atomic timetable batch migration missing invariant: ${value}`)
for (const value of ['parseAcademicGroupMessageBatch', 'starts', 'attendance_url', 'drive_url']) assert.ok(parser.includes(value), `Multi-class parser missing invariant: ${value}`)
assert.ok(parserTests.includes('splits a forwarded multi-course message'), 'Parser regression must cover multiple courses and scoped links')
assert.ok(parserTests.includes('groups WhatsApp messages and Zoom invitations'), 'Parser regression must cover WhatsApp exports and Zoom invite conflicts')
assert.ok(parserTests.includes('extracts weekly timetable rows as undated drafts'), 'Parser regression must cover recurring timetable drafts')

assert.ok(!/SUPABASE_SERVICE_ROLE_KEY:\s*['"]?eyJ/.test(workflow), 'Service-role credentials must never be hardcoded in workflow source')
assert.ok(readme.includes('Class timetable'), 'README must document the timetable feature')
assert.ok(readme.includes('one atomic database transaction'), 'README must document atomic batch publishing')
assert.ok(rlsTest.includes('select plan(19);'), 'Timetable RLS regression must run with a complete pgTAP assertion plan')
assert.ok(rlsTest.includes('service_role'), 'Timetable RLS regression must exercise the protected workflow publisher')
console.log('Academic timetable ingestion regression checks passed.')

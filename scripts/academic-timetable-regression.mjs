import assert from 'node:assert/strict'
import fs from 'node:fs'

const read = path => fs.readFileSync(new URL(path, import.meta.url), 'utf8')
const migration = read('../supabase/migrations/20261225130000_academic_timetable_ingestion.sql')
const page = read('../src/pages/Timetable.tsx')
const app = read('../src/App.tsx')
const nav = read('../src/components/layout/BottomNav.jsx')
const topNav = read('../src/components/layout/TopNav.jsx')
const workflow = read('../.github/workflows/academic-timetable-publish.yml')
const readme = read('../README.md')
const rlsTest = read('../supabase/tests/academic_timetable_rls.test.sql')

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
]) assert.ok(page.includes(value), `Timetable UI missing invariant: ${value}`)

assert.ok(app.includes("path=\"timetable\" element={<Timetable/>}"), 'Timetable must be mounted under the authenticated application layout')
assert.ok(nav.includes("to: '/timetable'"), 'Timetable must be reachable from mobile navigation')
assert.ok(topNav.includes("'/timetable','Timetable',CalendarDays"), 'Timetable must be reachable from desktop navigation')

for (const value of [
  'workflow_dispatch:',
  'SUPABASE_URL',
  'SUPABASE_SERVICE_ROLE_KEY',
  'save_academic_class_session',
  'between 1 and 30 class sessions',
  'source_message',
  'http:',
  'https:',
]) assert.ok(workflow.includes(value), `Timetable publisher workflow missing invariant: ${value}`)

assert.ok(!/SUPABASE_SERVICE_ROLE_KEY:\s*['"]?eyJ/.test(workflow), 'Service-role credentials must never be hardcoded in workflow source')
assert.ok(readme.includes('Class timetable'), 'README must document the timetable feature')
assert.ok(rlsTest.includes('select plan(19);'), 'Timetable RLS regression must run with a complete pgTAP assertion plan')
assert.ok(rlsTest.includes('service_role'), 'Timetable RLS regression must exercise the protected workflow publisher')
console.log('Academic timetable ingestion regression checks passed.')

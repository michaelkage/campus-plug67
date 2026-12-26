import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const read = file => fs.readFileSync(path.join(root, file), 'utf8')
const universityMigration = read('supabase/migrations/20261226125152_canonical_university_inputs.sql')
const directoryMigration = read('supabase/migrations/20261226125224_academic_directory_read_rpc.sql')
const triggerPrivilegeMigration = read('supabase/migrations/20261226125735_revoke_identity_trigger_execute.sql')
const emailDomainMigration = read('supabase/migrations/20261226130031_seed_unilag_email_domains.sql')
const profile = read('src/pages/Profile.jsx')
const timetable = read('src/pages/Timetable.tsx')
const auth = read('src/contexts/AuthContext.tsx')
const workflow = read('.github/workflows/academic-timetable-publish.yml')

for (const invariant of [
  "VALUES ('University of Lagos', 'university-of-lagos'",
  'CREATE OR REPLACE FUNCTION public.canonicalize_university_value()',
  'Unknown university',
  "t.table_type = 'BASE TABLE'",
  'CREATE TRIGGER campus_canonical_university',
  'group_chat_members',
  'group_chat_messages',
]) assert.ok(universityMigration.includes(invariant), `Canonical identity migration missing: ${invariant}`)

assert.ok(directoryMigration.includes('public.get_my_academic_directory()'))
assert.ok(directoryMigration.includes('auth.uid() IS NOT NULL'))
assert.ok(directoryMigration.includes('GRANT EXECUTE ON FUNCTION public.get_my_academic_directory() TO authenticated'))
assert.ok(triggerPrivilegeMigration.includes('REVOKE ALL ON FUNCTION public.guard_profile_institution_identity()'))
assert.ok(triggerPrivilegeMigration.includes('REVOKE ALL ON FUNCTION public.sync_allowed_domain_institution()'))
assert.ok(emailDomainMigration.includes("('unilag.edu.ng', 'University of Lagos', true)"))
assert.ok(emailDomainMigration.includes("('live.unilag.edu.ng', 'University of Lagos', true)"))

assert.ok(profile.includes("supabase.rpc('get_my_academic_directory')"))
assert.ok(profile.includes('facultyOptions.map'))
assert.ok(profile.includes('programmeOptions.map'))
assert.ok(!profile.includes('@/data/academicOptions'))
assert.ok(!profile.includes('DEPARTMENTS'), 'Profile faculty options must come from the academic directory')

assert.ok(timetable.includes("(supabase as any).rpc('get_my_academic_directory')"))
assert.ok(timetable.includes('facultyOptions.map'))
assert.ok(timetable.includes('programmeOptions.map'))
assert.ok(!timetable.includes('Programme<input'), 'Timetable programme must be selected, not typed')

const signUp = auth.slice(auth.indexOf(' const signUp=async('), auth.indexOf(' const signIn=async('))
assert.ok(!signUp.includes('university:'), 'Signup must not accept a typed university label')
assert.ok(!auth.includes('safeUpdates.university'), 'Profile updates must not accept a client-supplied university')

assert.ok(workflow.includes('type: choice'))
assert.ok(workflow.includes('- University of Lagos'))
assert.ok(workflow.includes('SELECTED_UNIVERSITY'))
assert.ok(workflow.includes('item.university = university'))
assert.ok(!workflow.includes("const required = ['university', 'course_code'"))

console.log('Canonical university and academic-directory input regression checks passed.')

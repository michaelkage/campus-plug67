import assert from 'node:assert/strict'
import fs from 'node:fs'

const read = path => fs.readFileSync(new URL(path, import.meta.url), 'utf8')
const migration = read('../supabase/migrations/20261226114031_department_identity_and_registry.sql')
const officialCatalog = read('../supabase/migrations/20261226114622_official_unilag_department_catalog.sql')
const identityLedger = read('../supabase/migrations/20261226140000_department_identity_and_registry.sql')
const matricGrant = read('../supabase/migrations/20261226115206_matric_signin_service_grant.sql')
const api = read('../department-api/src/main.rs')
const apiClient = read('../src/lib/departmentApi.ts')
const workspace = read('../src/pages/DepartmentWorkspace.tsx')
const timetable = read('../src/pages/Timetable.tsx')
const app = read('../src/App.tsx')
const nav = read('../src/components/layout/TopNav.jsx')
const login = read('../src/pages/Auth.jsx')
const portal = read('../src/pages/DepartmentHub.jsx')
const auth = read('../src/contexts/AuthContext.tsx')
const bottomNav = read('../src/components/layout/BottomNav.jsx')
const docs = read('../department-api/README.md')
const academicOptions = read('../src/data/academicOptions.js')
const profilePage = read('../src/pages/Profile.jsx')
const matricSignIn = read('../supabase/functions/sign-in-with-matric/index.ts')
const supabaseConfig = read('../supabase/config.toml')

for (const value of [
  'campus_plug_user_id',
  'campus_plug_enabled',
  'campus_plug_linked_at',
  'CREATE TABLE IF NOT EXISTS public.cp_departments',
  'UNIQUE (university, name)',
  'cp_students_university_department_fkey',
  'cp_departments_no_browser_access',
  'cp_departments_api_read',
  'GRANT SELECT ON public.cp_departments TO cp_department_api',
]) assert.ok(migration.includes(value), `Identity migration missing invariant: ${value}`)

assert.ok(identityLedger.includes('full department identity schema is applied by'), 'Historical migration ledger entry must remain a no-op')
assert.ok(matricGrant.includes('GRANT SELECT (matric_number, campus_plug_user_id, is_active)'), 'Matric sign-in must have only narrow service-role lookup grants')
assert.equal((officialCatalog.split("('University of Lagos',").length - 1), 98, 'Official UNILAG catalogue must seed 98 departments')
for (const value of ['Architecture','Basic Clinical Sciences','Communication and Media Studies','Computing and Informatics','Health Professions','Physical and Earth Sciences','Building Department']) assert.ok(officialCatalog.includes(value), `Official department catalogue missing ${value}`)

for (const value of [
  '/auth/v1/user',
  'verify_supabase_identity',
  'link_campus_plug',
  'campus_plug_sso',
  'set_campus_plug_integration',
  'auth_version=auth_version+1',
  'campus_plug_user_id',
  'campus_plug_enabled',
  'auth_source.as_deref() == Some("campus_plug")',
  'claims.campus_plug_user_id',
  'struct DepartmentTokenIdentity',
  'Duration::hours(1)',
  '"expires_in":3600',
]) assert.ok(api.includes(value), `Department API missing identity invariant: ${value}`)

for (const value of [
  '/api/v1/departments',
  '/api/v1/auth/link-campus-plug',
  '/api/v1/auth/campus-plug',
  '/api/v1/auth/integration',
  'setDepartmentIntegration',
]) assert.ok(apiClient.includes(value), `Department API client missing endpoint: ${value}`)

for (const value of [
  'departmentCampusPlugSignIn',
  'linkDepartmentIdentity',
  'setDepartmentIntegration(accessToken,false)',
  'departmentSessions',
  'departmentFeed',
  'departmentResources',
  'window.setInterval',
  '45*60*1000',
  'Opt out',
  'separate department credentials',
  'DepartmentAdminPanel',
  "student?.role==='department_admin'",
]) assert.ok(workspace.includes(value), `Integrated department workspace missing invariant: ${value}`)

assert.ok(app.includes('<Route path="/department-login" element={<DepartmentHub/>}/>'), 'Separate matric/password portal route must remain available')
assert.ok(app.includes('<Route path="department" element={<DepartmentWorkspace/>}/>'), 'Department workspace must live inside the authenticated Campus Plug layout')
assert.ok(nav.includes("['/department','Department Plug',GraduationCap]"), 'Main navigation must expose Department Plug')
assert.ok(bottomNav.includes("label: 'Department Plug', note: 'Your classes, attendance and resources'"), 'Mobile navigation must expose Department Plug')
for (const value of ['fetchDepartmentSessions','getDepartmentToken','department-class-sessions','source: \'department\'','Open department attendance']) assert.ok(timetable.includes(value), `Main Campus Plug timetable missing integrated department classes: ${value}`)
assert.ok(auth.includes('clearDepartmentToken();await supabase.auth.signOut()'), 'Campus Plug sign-out must clear the integrated department session')
assert.ok(/if\(!nextSession\?\.user\)\s*\{\s*clearDepartmentToken\(\)/.test(auth), 'Lost Campus Plug sessions must clear integrated department access')
assert.ok(auth.includes("supabase.functions.invoke('sign-in-with-matric'"), 'Campus Plug auth must exchange matric sign-in through the secure Edge Function')
assert.ok(auth.includes('supabase.auth.setSession({access_token,refresh_token})'), 'Matric sign-in must establish a normal Supabase session')
for (const value of ['consume_rate_limit_keyed','campus_plug_user_id','auth.admin.getUserById','signInWithPassword','p_limit: 5','p_window_seconds: 900','Invalid matric number or password']) assert.ok(matricSignIn.includes(value), `Matric sign-in security missing ${value}`)
assert.ok(login.includes('Email or matric number'), 'Campus Plug sign-in must advertise email or matric')
assert.ok(login.includes("type={mode === 'signup' ? 'email' : 'text'}"), 'Signup must keep email validation while sign-in accepts matric numbers')
assert.ok(supabaseConfig.includes('[functions.sign-in-with-matric]') && supabaseConfig.includes('verify_jwt = false'), 'Matric sign-in Edge Function must keep its explicit credential-auth mode')
assert.ok(workspace.includes('to="/timetable"'), 'Department workspace must link back to the Campus Plug timetable')
assert.ok(login.includes('Department Plug student or staff?'), 'Auth page must explain separate department login')
assert.ok(login.includes('surname in lowercase'), 'Auth page must explain the temporary department password')
assert.ok(auth.includes('separate Department Plug login'), 'Campus Plug matric errors must direct department-only users to the separate portal')
assert.ok(portal.includes('surname in lowercase'), 'Department login must explain the student temporary password')
assert.ok(portal.includes('password assigned during administrator setup'), 'Department login must distinguish administrator credentials')
assert.ok(login.includes('to="/department-login"'), 'Separate department login must be reachable')
assert.ok(portal.includes('departmentCount'), 'Standalone portal must discover departments dynamically')
for (const value of ['Architecture','Basic Clinical Sciences','Communication and Media Studies','Computing and Informatics','Creative Arts','Dental Sciences','Health Professions','Life Sciences','Physical and Earth Sciences','Cybersecurity and Software Engineering','Landscape Architecture and Urban Design']) assert.ok(academicOptions.includes(value), `Profile academic options missing ${value}`)
const facultyList = academicOptions.match(/export const DEPARTMENTS = \[([\s\S]*?)\]/)?.[1] || ''
assert.equal((facultyList.match(/^  '/gm) || []).length, 19, 'New profile selections must show the 19 official UNILAG faculties')
for (const legacy of ['Sciences','Medicine & Health Sciences','Arts & Humanities','Agriculture & Food Sciences']) assert.ok(academicOptions.includes(`'${legacy}': [`), `Legacy profile mapping must remain for ${legacy}`)
assert.ok(academicOptions.includes("Other: ['Other']"), 'Legacy Other profile mapping must remain available')
assert.ok(profilePage.includes('aria-label="Faculty"') && profilePage.includes('aria-label="Department / Programme"'), 'Profile must distinguish faculty from department selection')
assert.ok(docs.includes('Opting out sets `campus_plug_enabled=false`'), 'Department API docs must explain revocable opt-out')
console.log('Department identity, opt-out and multi-department regression checks passed.')

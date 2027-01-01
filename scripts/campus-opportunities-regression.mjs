import assert from 'node:assert/strict'
import fs from 'node:fs'

const read = path => fs.readFileSync(new URL(path, import.meta.url), 'utf8')
const migration = read('../supabase/migrations/20261230100000_campus_opportunities.sql')
const nationalMigration = read('../supabase/migrations/20261230110000_campus_opportunities_national_visibility.sql')
const editorialMigration = read('../supabase/migrations/20261230120000_campus_opportunities_editorial_sources.sql')
const adminMigration = read('../supabase/migrations/20261230210000_platform_admin_registry_and_opportunity_categories.sql')
const eventMigration = read('../supabase/migrations/20261230213000_opportunity_event_dates_and_audience.sql')
const expiryMigration = read('../supabase/migrations/20261231230000_campus_opportunity_expiry_and_eligibility.sql')
const matcherMigration = read('../supabase/migrations/20261231235900_opportunity_profile_eligibility_matcher.sql')
const openAccessMigration = read('../supabase/migrations/20270101150000_opportunity_open_access_eligibility.sql')
const secureOpportunityLinksMigration = read('../supabase/migrations/20270101160000_secure_opportunity_application_links.sql')
const openAccessGuardMigration = read('../supabase/migrations/20270101170000_guard_open_access_true.sql')
const matcher = read('../src/lib/opportunityEligibility.ts')
const eligibilityProfilePanel = read('../src/components/opportunities/EligibilityProfilePanel.tsx')
const eligibilityCriteriaEditor = read('../src/components/opportunities/EligibilityCriteriaEditor.tsx')
const adminServerMigration = read('../supabase/migrations/20261230220000_platform_admin_server_rpc.sql')
const serviceRoleMigration = read('../supabase/migrations/20261230225000_platform_admin_service_role_bypass.sql')
const platformAdminHelper = read('../supabase/functions/_shared/platform-admin.ts')
const page = read('../src/pages/CampusOpportunities.tsx')
const app = read('../src/App.tsx')
const topNav = read('../src/components/layout/TopNav.jsx')
const bottomNav = read('../src/components/layout/BottomNav.jsx')
const readme = read('../README.md')

for (const value of [
  'create table if not exists public.campus_opportunities',
  'enable row level security',
  'revoke all on table public.campus_opportunities from public, anon',
  'grant select, insert, update on table public.campus_opportunities to authenticated',
  'Students read published campus opportunities',
  'Platform admins read all campus opportunities',
  'Students read own opportunity submissions',
  'Students submit opportunities for review',
  'Students edit their pending opportunity submissions',
  'Platform admins moderate campus opportunities',
  "status = 'pending_review'",
  "status = 'published'",
  'public.is_platform_admin()',
  'guard_campus_opportunity_review',
  'application_url ~*',
  'source_url is null or source_url ~*',
]) assert.ok(migration.toLowerCase().includes(value.toLowerCase()), `Campus opportunities migration missing invariant: ${value}`)

for (const value of [
  'Share an opportunity',
  'Submit for review',
  'pending_review',
  'Verify & publish',
  'Original source',
  'Jobs',
  'Events & lectures',
  'Conferences',
  'Workshops',
  'application_url',
  'source_url',
  'deadline',
  'eligibility',
  'isSafeHttpUrl',
  'isDeadlinePassed',
  'isOpportunityExpired',
  'expiryTick',
  'window.setInterval',
  'expires_at',
  'Show expired',
  'evaluateOpportunityEligibility',
  'Application link locked',
  'profile does not meet the requirements',
  'Applications closed',
  'myPendingCount',
  'All Nigerian Universities',
  'platform-admin',
  "supabase.rpc('is_platform_admin')",
  'audience',
  'status',
]) assert.ok(page.includes(value), `Campus opportunities UI missing invariant: ${value}`)

for (const value of ['private.platform_admins','private.is_platform_admin()','SECURITY DEFINER','REVOKE ALL ON TABLE private.platform_admins FROM PUBLIC, anon, authenticated','GRANT ALL ON TABLE private.platform_admins TO service_role','SECURITY INVOKER','GRANT EXECUTE ON FUNCTION public.is_platform_admin() TO authenticated',"'job'","'event'","'conference'","'workshop'"]) assert.ok(adminMigration.includes(value), `Secure admin migration missing invariant: ${value}`)
for (const value of ['starts_at timestamptz','ends_at timestamptz','faculty text','department text']) assert.ok(eventMigration.includes(value), `Event metadata migration missing: ${value}`)
assert.ok(expiryMigration.includes('ADD COLUMN IF NOT EXISTS expires_at date') && expiryMigration.includes('NEW.eligibility') && expiryMigration.includes('length(btrim(NEW.eligibility))'), 'Expiry migration must add explicit expiry metadata and require eligibility before publishing')
assert.ok(matcherMigration.includes('CREATE TABLE IF NOT EXISTS public.student_eligibility_profiles') && matcherMigration.includes('user_id = (SELECT auth.uid())') && matcherMigration.includes('eligibility_criteria'), 'Matcher migration must create a private owner-scoped profile and structured criteria')
assert.ok(matcher.includes("export type EligibilityStatus = 'eligible' | 'not_eligible' | 'needs_info'") && matcher.includes('min_cgpa') && matcher.includes('manual_review'), 'Matcher must support positive, negative and incomplete outcomes plus manual review')
assert.ok(openAccessMigration.includes("'manual_review','open_access'") && openAccessMigration.includes("jsonb_typeof(v_value) <> 'boolean'") && openAccessMigration.includes('Open-access listings cannot also have profile restrictions'), 'Database must validate explicit open-access criteria without allowing them to bypass real restrictions')
assert.ok(openAccessGuardMigration.includes("IS DISTINCT FROM 'true'::jsonb") && openAccessGuardMigration.includes('guard_opportunity_open_access_true'), 'Database must reject false open-access flags instead of treating them as an empty eligibility bypass')
assert.ok(matcher.includes('entry !== true') && matcher.includes('open_access may only be true'), 'Client matcher must reject false open-access flags too')
assert.ok(secureOpportunityLinksMigration.includes('REVOKE SELECT ON TABLE public.campus_opportunities FROM authenticated') && secureOpportunityLinksMigration.includes('get_eligible_campus_opportunity_links') && secureOpportunityLinksMigration.includes('private.assert_opportunity_text_match'), 'Application and source URLs must be hidden from direct table reads and released only after server-side profile matching')
assert.ok(secureOpportunityLinksMigration.includes('get_campus_opportunity_links') && secureOpportunityLinksMigration.includes('o.status = \'pending_review\''), 'Only admins or the submitter of a pending record may retrieve review links')
assert.ok(page.includes('get_eligible_campus_opportunity_links') && page.includes('get_campus_opportunity_links') && page.includes('window.location.assign(url)'), 'UI must request links from server-side eligibility RPCs, not read URLs from the public listing query')
assert.ok(page.includes('has_source_url') && !page.includes('item.application_url') && !page.includes('item.source_url'), 'Public opportunity queries must not retrieve protected application/source URL values')
assert.ok(matcher.includes('criteria.open_access === true') && eligibilityCriteriaEditor.includes('No profile restrictions published (open access)'), 'Open-access opportunities must be explicitly marked by an admin and bypass profile matching only when no profile restrictions exist')
assert.ok(eligibilityProfilePanel.includes("from('student_eligibility_profiles')") && eligibilityProfilePanel.includes('not document-verified'), 'Student eligibility data must be private and clearly labelled as self-reported')
assert.ok(!page.includes('eligibilityConfirmed'), 'The old self-attestation checkbox must be removed')
assert.ok(page.includes('EligibilityCriteriaEditor') && eligibilityCriteriaEditor.includes('validateOpportunityEligibilityCriteria') && eligibilityCriteriaEditor.includes('Save screening rules'), 'Platform admins must be able to configure validated structured criteria before publication')
assert.ok(page.includes('Event starts') && page.includes('Continue to event'), 'Event form and card actions must support event listings')
assert.ok(page.includes("localTime === '00:00' || localTime === '23:59'"), 'Date-only event boundaries must not be displayed as invented clock times')
assert.ok(serviceRoleMigration.includes("COALESCE(current_setting('request.jwt.claim.role', true) = 'service_role', false)"), 'Trusted service-role database operations retain their backend-only bypass')
assert.ok(adminServerMigration.includes('GRANT EXECUTE ON FUNCTION public.is_platform_admin_for_user(uuid) TO service_role'), 'Server-only admin check must be service-role restricted')
assert.ok(platformAdminHelper.includes('is_platform_admin_for_user'), 'Edge Function helper must query the private registry')
for (const path of ['../supabase/functions/admin-gear-rentals/index.ts','../supabase/functions/resolve-gear-rental-dispute/index.ts','../supabase/functions/admin-refund-escrow/index.ts']) { const source = read(path); assert.ok(source.includes('isPlatformAdmin'), `${path} must use registry-backed authorization`); assert.ok(!source.includes('app_metadata?.role'), `${path} must not trust role claims`); }
assert.ok(!page.includes('user?.app_metadata'), 'Admin UI must not trust JWT role labels directly')
assert.ok(page.includes("supabase.rpc('is_platform_admin')"), 'Admin UI must read the server-authoritative admin registry')
assert.ok(nationalMigration.includes('Platform admins submit national opportunities'), 'National submissions must be restricted to platform admins')
assert.ok(editorialMigration.includes('ALTER COLUMN submitted_by DROP NOT NULL'), 'Official editorial listings must not be attributed to a student submitter')
assert.ok(editorialMigration.includes('NULL for platform-curated listings'), 'Editorial source attribution must be documented')
assert.ok(nationalMigration.includes("university = 'All Nigerian Universities'"), 'National scope must be visible to all university profiles')
assert.ok(app.includes("path=\"opportunities\" element={<CampusOpportunities/>}"), 'Opportunities route must be authenticated and mounted')
assert.ok(app.includes("import('@/pages/CampusOpportunities')"), 'Opportunities page must be lazy-loaded')
assert.ok(topNav.includes("['/opportunities','Campus Opportunities',Briefcase]"), 'Desktop navigation must expose opportunities')
assert.ok(bottomNav.includes("{ to: '/opportunities', icon: Briefcase, label: 'Opportunities'"), 'Mobile navigation must expose opportunities')
assert.ok(readme.includes('Campus Opportunities'), 'README must document the feature')
assert.ok(!/\bservice_role\b/.test(page), 'Browser page must not reference service-role credentials')
assert.ok(!/status:\s*['"]published['"]/.test(page.slice(page.indexOf('const submit'), page.indexOf('const moderate'))), 'Student submissions must never publish directly')
console.log('Campus opportunities regression checks passed.')

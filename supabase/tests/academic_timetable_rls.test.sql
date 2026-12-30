-- Academic timetable row isolation and privileged publishing regression.
-- Runs against the disposable local Supabase database during supabase test db.

begin;

-- Canonical university values are directory-backed. Add a second test-only
-- institution so cross-campus isolation remains covered without free-text labels.
insert into public.institutions (name, slug, country_code, timezone, is_active)
values ('Other Test University', 'other-test-university', 'NG', 'Africa/Lagos', true)
on conflict (normalized_name) do nothing;
select plan(19);

insert into public.academic_class_sessions (
  id, university, course_code, title, starts_at, status, verification_status
) values
  ('c4000000-0000-4000-8000-000000000004', 'University of Lagos', 'CSC 200', 'Algorithms', '2027-01-12 09:00:00+01', 'scheduled', 'confirmed'),
  ('c5000000-0000-4000-8000-000000000005', 'Other Test University', 'MTH 201', 'Calculus', '2027-01-12 11:00:00+01', 'scheduled', 'provisional');

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('c1000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'academic-admin@campusplug.test', '', now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
  ('c2000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'academic-student-a@campusplug.test', '', now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()),
  ('c3000000-0000-4000-8000-000000000003', 'authenticated', 'authenticated', 'academic-student-b@campusplug.test', '', now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now())
on conflict (id) do nothing;

insert into private.platform_admins (user_id, active, grant_reason)
values ('c1000000-0000-4000-8000-000000000001', true, 'Academic timetable database test fixture')
on conflict (user_id) do update set active = true, grant_reason = excluded.grant_reason;

-- The auth.users trigger creates the base profiles; use the trusted fixture role
-- to set university fields without weakening the production profile guard.
select set_config('request.jwt.claim.sub', '', true);
select set_config('request.jwt.claims', '{"role":"service_role"}', true);

insert into public.profiles (id, email, full_name, university)
values
  ('c1000000-0000-4000-8000-000000000001', 'academic-admin@campusplug.test', 'Academic Admin', 'University of Lagos'),
  ('c2000000-0000-4000-8000-000000000002', 'academic-student-a@campusplug.test', 'Student A', 'University of Lagos'),
  ('c3000000-0000-4000-8000-000000000003', 'academic-student-b@campusplug.test', 'Student B', 'Other Test University')
on conflict (id) do update set
  email = excluded.email,
  full_name = excluded.full_name,
  university = excluded.university;

-- The anon role receives no table grants.
set local role anon;
select throws_ok(
  $$select * from public.academic_class_sessions$$,
  '42501', null,
  'Anonymous visitors cannot read the campus timetable'
);
reset role;

-- Student A sees only their own university's timetable.
set local role authenticated;
select set_config('request.jwt.claim.sub', 'c2000000-0000-4000-8000-000000000002', true);
select set_config('request.jwt.claims', '{"sub":"c2000000-0000-4000-8000-000000000002","role":"authenticated","app_metadata":{}}', true);

select is(auth.uid()::text, 'c2000000-0000-4000-8000-000000000002', 'Student JWT subject is available to RLS');
select is(auth.jwt() ->> 'role', 'authenticated', 'Student JWT role is available to RLS');
select is((select university from public.profiles where id = auth.uid()), 'University of Lagos', 'Student can resolve their own university profile');

select is(
  (select count(*) from public.academic_class_sessions),
  1::bigint,
  'Student A sees exactly their university timetable rows'
);
select is(
  (select count(*) from public.academic_class_sessions where university = 'Other Test University'),
  0::bigint,
  'Student A cannot read another university timetable'
);
select is_empty(
  $$select * from public.academic_class_update_evidence$$,
  'Students cannot read private group-chat source evidence'
);
select throws_ok(
  $$insert into public.academic_class_sessions (university, course_code, title, starts_at)
    values ('University of Lagos', 'CSC 999', 'Forged class', now())$$,
  '42501', null,
  'Students cannot publish timetable sessions'
);
select is_empty(
  $$update public.academic_class_sessions set title = 'Tampered' where id = 'c4000000-0000-4000-8000-000000000004' returning id$$,
  'Students cannot update timetable sessions'
);
select throws_ok(
  $$delete from public.academic_class_sessions where id = 'c4000000-0000-4000-8000-000000000004'$$,
  '42501', null,
  'Students cannot delete timetable sessions'
);
select throws_ok(
  $$insert into public.academic_class_update_evidence (session_id, source_message)
    values ('c4000000-0000-4000-8000-000000000004', 'Forged group message')$$,
  '42501', null,
  'Students cannot insert private source evidence'
);

-- Platform admins publish through the same restricted RPC used by the app.
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', 'c1000000-0000-4000-8000-000000000001', true);
select set_config('request.jwt.claims', '{"sub":"c1000000-0000-4000-8000-000000000001","role":"authenticated","app_metadata":{}}', true);
select is(auth.uid()::text, 'c1000000-0000-4000-8000-000000000001', 'Admin JWT subject is available to RLS');
select ok(public.is_platform_admin(), 'Admin authority comes from the private registry, not JWT role metadata');

select results_eq(
  $$select course_code from public.save_academic_class_session(
    '{"university":"University of Lagos","course_code":"CSC 301","title":"Data Structures","starts_at":"2027-01-12T10:00:00+01:00","ends_at":"2027-01-12T12:00:00+01:00","attendance_required":true,"attendance_notes":"Bring student ID and sign the attendance sheet.","attendance_url":"https://forms.google.com/test","drive_url":"https://drive.google.com/drive/folders/test","verification_status":"confirmed"}'::jsonb,
    'CSC 301 lecture: attendance is mandatory.',
    'CSC 300L class GC'
  )$$,
  array['CSC 301']::text[],
  'A platform admin publishes a class announcement'
);
select is(
  (select count(*) from public.academic_class_update_evidence where source_group = 'CSC 300L class GC'),
  1::bigint,
  'The original announcement is retained in private evidence'
);

reset role;
select is(
  (select count(*) from public.notifications where user_id = 'c2000000-0000-4000-8000-000000000002' and type = 'class_alert'),
  1::bigint,
  'The database trigger creates a class notification for the matching campus'
);

-- A different student still cannot inspect the original group-chat message.
set local role authenticated;
select set_config('request.jwt.claim.sub', 'c2000000-0000-4000-8000-000000000002', true);
select set_config('request.jwt.claims', '{"sub":"c2000000-0000-4000-8000-000000000002","role":"authenticated","app_metadata":{}}', true);
select is(
  (select count(*) from public.notifications where user_id = 'c2000000-0000-4000-8000-000000000002' and type = 'class_alert'),
  1::bigint,
  'Publishing a class update notifies students at that university'
);
select is_empty(
  $$select * from public.academic_class_update_evidence$$,
  'Students cannot read source evidence even after a class is published'
);

-- The GitHub Actions service-role path is restricted to the server-side key.
reset role;
set local role service_role;
select set_config('request.jwt.claim.sub', '', true);
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
select results_eq(
  $$select course_code from public.save_academic_class_session(
    '{"university":"University of Lagos","course_code":"CSC 302","title":"Operating Systems","starts_at":"2027-01-13T10:00:00+01:00","attendance_required":false,"verification_status":"provisional"}'::jsonb,
    null,
    null
  )$$,
  array['CSC 302']::text[],
  'The protected workflow can publish a validated class session'
);

reset role;
select * from finish();
rollback;

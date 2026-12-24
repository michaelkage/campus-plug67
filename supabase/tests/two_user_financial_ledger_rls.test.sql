-- Two-user RLS isolation regression.
-- Runs against the disposable local Supabase database during `supabase test db`.
-- All fixtures are rolled back; no staging or production account is touched.

begin;

select plan(6);

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  (
    'a1000000-0000-4000-8000-000000000001',
    'authenticated', 'authenticated', 'rls-student-a@campusplug.test', '',
    now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()
  ),
  (
    'b2000000-0000-4000-8000-000000000002',
    'authenticated', 'authenticated', 'rls-student-b@campusplug.test', '',
    now(), '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, now(), now()
  )
on conflict (id) do nothing;

insert into public.financial_ledger (
  user_id, amount, currency, direction, source, idempotency_key
) values
  (
    'a1000000-0000-4000-8000-000000000001',
    12500, 'NGN', 'credit', 'rls_two_user_fixture', 'rls-two-user-a'
  ),
  (
    'b2000000-0000-4000-8000-000000000002',
    8750, 'NGN', 'credit', 'rls_two_user_fixture', 'rls-two-user-b'
  )
on conflict (user_id, idempotency_key) do nothing;

insert into public.payment_events (event_id, event_type, reference)
values ('rls-two-user-private-event', 'fixture', 'rls-two-user-private-reference')
on conflict (provider, event_id) do nothing;

-- Student A must only see A's financial rows and must not be able to write
-- directly to the append-only financial ledger.
set local role authenticated;
select set_config('request.jwt.claim.sub', 'a1000000-0000-4000-8000-000000000001', true);
select set_config(
  'request.jwt.claims',
  '{"sub":"a1000000-0000-4000-8000-000000000001","role":"authenticated"}',
  true
);

select is(
  (select count(*) from public.financial_ledger),
  1::bigint,
  'Student A sees exactly their own financial ledger row'
);
select is(
  (select count(*) from public.financial_ledger where user_id = 'b2000000-0000-4000-8000-000000000002'),
  0::bigint,
  'Student A cannot read Student B financial ledger rows'
);
select throws_ok(
  $$insert into public.financial_ledger (user_id, amount, currency, direction, source)
    values ('a1000000-0000-4000-8000-000000000001', 1, 'NGN', 'credit', 'rls_attack')$$,
  '42501',
  null,
  'Student A cannot insert or forge financial ledger entries'
);
select throws_ok(
  $$select * from public.payment_events$$,
  '42501',
  null,
  'Authenticated students cannot read private provider payment events'
);

-- Switch identity without leaving the authenticated database role. This
-- verifies the same policy in the opposite direction rather than relying on
-- a single user's visibility result.
select set_config('request.jwt.claim.sub', 'b2000000-0000-4000-8000-000000000002', true);
select set_config(
  'request.jwt.claims',
  '{"sub":"b2000000-0000-4000-8000-000000000002","role":"authenticated"}',
  true
);

select is(
  (select count(*) from public.financial_ledger),
  1::bigint,
  'Student B sees exactly their own financial ledger row'
);
select is(
  (select count(*) from public.financial_ledger where user_id = 'a1000000-0000-4000-8000-000000000001'),
  0::bigint,
  'Student B cannot read Student A financial ledger rows'
);

reset role;
select * from finish();
rollback;

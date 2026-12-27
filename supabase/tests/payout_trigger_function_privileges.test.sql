begin;

select plan(4);

select ok(
  NOT has_function_privilege('anon', 'public.credit_seller_earnings_after_external_payout()', 'EXECUTE'),
  'Anonymous clients cannot execute the trigger-only seller payout function'
);

select ok(
  NOT has_function_privilege('authenticated', 'public.credit_seller_earnings_after_external_payout()', 'EXECUTE'),
  'Signed-in clients cannot execute the trigger-only seller payout function'
);

select ok(
  NOT EXISTS (
    SELECT 1
    FROM pg_proc p
    CROSS JOIN LATERAL aclexplode(COALESCE(p.proacl, acldefault('f', p.proowner))) acl
    WHERE p.oid = 'public.credit_seller_earnings_after_external_payout()'::regprocedure
      AND acl.grantee = 0
      AND acl.privilege_type = 'EXECUTE'
  ),
  'PUBLIC has no EXECUTE grant on the trigger-only seller payout function'
);

select ok(
  EXISTS (
    SELECT 1
    FROM pg_trigger t
    WHERE t.tgrelid = 'public.transactions'::regclass
      AND t.tgname = 'trg_credit_seller_earnings_after_external_payout'
      AND t.tgenabled = 'O'
      AND NOT t.tgisinternal
  ),
  'The transaction payout trigger remains enabled after restricting direct execution'
);

select * from finish();
rollback;

-- This SECURITY DEFINER function is an AFTER UPDATE trigger target only.
-- It must never be callable as an RPC by anon or signed-in app users.
-- Trigger execution does not require the invoking role to hold EXECUTE.
REVOKE EXECUTE ON FUNCTION public.credit_seller_earnings_after_external_payout()
  FROM PUBLIC, anon, authenticated;

NOTIFY pgrst, 'reload schema';

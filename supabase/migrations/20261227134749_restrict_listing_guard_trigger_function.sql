-- The listing lifecycle guard is an internal SECURITY DEFINER trigger function.
-- No API role or worker needs to invoke it directly; database triggers execute it.
REVOKE EXECUTE ON FUNCTION public.guard_listing_lifecycle()
  FROM PUBLIC, anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';

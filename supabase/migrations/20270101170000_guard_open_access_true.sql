-- open_access is a deliberate opt-in, never a false/empty substitute for eligibility rules.
BEGIN;

CREATE OR REPLACE FUNCTION public.guard_opportunity_open_access_true()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
BEGIN
  IF NEW.eligibility_criteria ? 'open_access'
     AND NEW.eligibility_criteria -> 'open_access' IS DISTINCT FROM 'true'::jsonb THEN
    RAISE EXCEPTION 'open_access may only be true; omit it when profile restrictions apply';
  END IF;
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.guard_opportunity_open_access_true() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS guard_opportunity_open_access_true ON public.campus_opportunities;
CREATE TRIGGER guard_opportunity_open_access_true
  BEFORE INSERT OR UPDATE OF eligibility_criteria ON public.campus_opportunities
  FOR EACH ROW EXECUTE FUNCTION public.guard_opportunity_open_access_true();

COMMENT ON FUNCTION public.guard_opportunity_open_access_true() IS
  'Rejects false open_access flags so an empty criteria object cannot accidentally unlock protected application links.';

COMMIT;
-- Give rolling listings a freshness expiry and automatically set expiry for future publications.
BEGIN;
ALTER TABLE public.campus_opportunities DISABLE TRIGGER campus_opportunities_review_guard;
UPDATE public.campus_opportunities
SET expires_at = COALESCE(expires_at, deadline, ((COALESCE(reviewed_at, created_at) AT TIME ZONE 'Africa/Lagos')::date + 30))
WHERE status = 'published';
ALTER TABLE public.campus_opportunities ENABLE TRIGGER campus_opportunities_review_guard;

CREATE OR REPLACE FUNCTION public.guard_campus_opportunity_review()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD.status <> 'pending_review' AND NOT public.is_platform_admin() THEN
      RAISE EXCEPTION 'Only pending submissions can be edited by their author';
    END IF;
    IF (NEW.submitted_by, NEW.university, NEW.status, NEW.reviewed_by, NEW.reviewed_at, NEW.verification_note)
       IS DISTINCT FROM
       (OLD.submitted_by, OLD.university, OLD.status, OLD.reviewed_by, OLD.reviewed_at, OLD.verification_note)
       AND NOT public.is_platform_admin() THEN
      RAISE EXCEPTION 'Only platform admins can change opportunity review fields';
    END IF;
    IF NEW.status IN ('published','rejected','closed','removed') AND public.is_platform_admin() THEN
      NEW.reviewed_at := COALESCE(NEW.reviewed_at, now());
      NEW.reviewed_by := COALESCE(NEW.reviewed_by, (SELECT auth.uid()));
    END IF;
  END IF;
  IF NEW.status = 'published' AND (NEW.eligibility IS NULL OR length(btrim(NEW.eligibility)) = 0) THEN
    RAISE EXCEPTION 'Published opportunities must include eligibility requirements';
  END IF;
  IF NEW.status = 'published' AND NEW.expires_at IS NULL THEN
    NEW.expires_at := COALESCE(NEW.deadline, (now() AT TIME ZONE 'Africa/Lagos')::date + 30);
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS campus_opportunities_review_guard ON public.campus_opportunities;
CREATE TRIGGER campus_opportunities_review_guard
  BEFORE INSERT OR UPDATE ON public.campus_opportunities
  FOR EACH ROW EXECUTE FUNCTION public.guard_campus_opportunity_review();
COMMENT ON COLUMN public.campus_opportunities.expires_at IS
  'Application deadline when known; otherwise a 30-day editorial freshness expiry. Rolling listings must be re-verified before this date to remain active.';
NOTIFY pgrst, 'reload schema';
COMMIT;
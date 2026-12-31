-- Campus Opportunities: explicit expiry dates and safe eligibility-gated outbound applications.
BEGIN;

ALTER TABLE public.campus_opportunities
  ADD COLUMN IF NOT EXISTS expires_at date;

-- Existing application deadlines are the best verified expiry source. Rolling
-- opportunities intentionally keep expires_at NULL and remain visible.
UPDATE public.campus_opportunities
SET expires_at = deadline
WHERE expires_at IS NULL AND deadline IS NOT NULL;

CREATE INDEX IF NOT EXISTS campus_opportunities_expiry_idx
  ON public.campus_opportunities(university, status, expires_at);

COMMENT ON COLUMN public.campus_opportunities.expires_at IS
  'Last date on which the listing should be treated as active. NULL means no verified expiry date; the UI falls back to deadline and event end.';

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
  IF NEW.expires_at IS NULL AND NEW.deadline IS NOT NULL THEN
    NEW.expires_at := NEW.deadline;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$function$;

NOTIFY pgrst, 'reload schema';
COMMIT;

-- Campus Opportunities: university-scoped discovery with approval-first publishing.
BEGIN;

CREATE TABLE IF NOT EXISTS public.campus_opportunities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  submitted_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  university text NOT NULL,
  title text NOT NULL CHECK (length(btrim(title)) BETWEEN 5 AND 180),
  organization text NOT NULL CHECK (length(btrim(organization)) BETWEEN 2 AND 160),
  category text NOT NULL CHECK (category IN ('scholarship','fellowship','internship','graduate_programme','grant','competition','volunteering','other')),
  summary text NOT NULL CHECK (length(btrim(summary)) BETWEEN 30 AND 2400),
  eligibility text CHECK (eligibility IS NULL OR length(eligibility) <= 2400),
  location text,
  application_url text NOT NULL CHECK (application_url ~* '^https?://'),
  source_url text CHECK (source_url IS NULL OR source_url ~* '^https?://'),
  deadline date,
  status text NOT NULL DEFAULT 'pending_review' CHECK (status IN ('pending_review','published','rejected','closed','removed')),
  verification_note text,
  reviewed_by uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (reviewed_by IS NULL OR status <> 'pending_review')
);

CREATE INDEX IF NOT EXISTS campus_opportunities_feed_idx
  ON public.campus_opportunities(university, status, deadline, created_at DESC);
CREATE INDEX IF NOT EXISTS campus_opportunities_category_idx
  ON public.campus_opportunities(university, category, status, deadline);

ALTER TABLE public.campus_opportunities ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.campus_opportunities FROM PUBLIC, anon;
GRANT SELECT, INSERT, UPDATE ON TABLE public.campus_opportunities TO authenticated;

DROP POLICY IF EXISTS "Students read published campus opportunities" ON public.campus_opportunities;
CREATE POLICY "Students read published campus opportunities"
  ON public.campus_opportunities FOR SELECT TO authenticated
  USING (
    status = 'published'
    AND (university = (SELECT p.university FROM public.profiles p WHERE p.id = (SELECT auth.uid()))
      OR public.is_platform_admin())
  );

DROP POLICY IF EXISTS "Platform admins read all campus opportunities" ON public.campus_opportunities;
CREATE POLICY "Platform admins read all campus opportunities"
  ON public.campus_opportunities FOR SELECT TO authenticated
  USING (public.is_platform_admin());

DROP POLICY IF EXISTS "Students read own opportunity submissions" ON public.campus_opportunities;
CREATE POLICY "Students read own opportunity submissions"
  ON public.campus_opportunities FOR SELECT TO authenticated
  USING (submitted_by = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Students submit opportunities for review" ON public.campus_opportunities;
CREATE POLICY "Students submit opportunities for review"
  ON public.campus_opportunities FOR INSERT TO authenticated
  WITH CHECK (
    submitted_by = (SELECT auth.uid())
    AND status = 'pending_review'
    AND reviewed_by IS NULL
    AND reviewed_at IS NULL
    AND verification_note IS NULL
    AND university = (SELECT p.university FROM public.profiles p WHERE p.id = (SELECT auth.uid()))
  );

DROP POLICY IF EXISTS "Students edit their pending opportunity submissions" ON public.campus_opportunities;
CREATE POLICY "Students edit their pending opportunity submissions"
  ON public.campus_opportunities FOR UPDATE TO authenticated
  USING (submitted_by = (SELECT auth.uid()) AND status = 'pending_review')
  WITH CHECK (
    submitted_by = (SELECT auth.uid())
    AND status = 'pending_review'
    AND reviewed_by IS NULL
    AND reviewed_at IS NULL
    AND verification_note IS NULL
    AND university = (SELECT p.university FROM public.profiles p WHERE p.id = (SELECT auth.uid()))
  );

DROP POLICY IF EXISTS "Platform admins moderate campus opportunities" ON public.campus_opportunities;
CREATE POLICY "Platform admins moderate campus opportunities"
  ON public.campus_opportunities FOR UPDATE TO authenticated
  USING (public.is_platform_admin())
  WITH CHECK (public.is_platform_admin());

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
  NEW.updated_at := now();
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS campus_opportunities_review_guard ON public.campus_opportunities;
CREATE TRIGGER campus_opportunities_review_guard
  BEFORE UPDATE ON public.campus_opportunities
  FOR EACH ROW EXECUTE FUNCTION public.guard_campus_opportunity_review();

COMMENT ON TABLE public.campus_opportunities IS
  'University-scoped student opportunities. Student submissions are private pending review until a platform admin publishes them.';
NOTIFY pgrst, 'reload schema';
COMMIT;

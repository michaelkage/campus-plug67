-- Allow verified platform-wide opportunities to reach students across Nigerian universities.
BEGIN;

DROP POLICY IF EXISTS "Students read published campus opportunities" ON public.campus_opportunities;
CREATE POLICY "Students read published campus opportunities"
  ON public.campus_opportunities FOR SELECT TO authenticated
  USING (
    status = 'published'
    AND (
      university = 'All Nigerian Universities'
      OR university = (SELECT p.university FROM public.profiles p WHERE p.id = (SELECT auth.uid()))
      OR public.is_platform_admin()
    )
  );

DROP POLICY IF EXISTS "Platform admins submit national opportunities" ON public.campus_opportunities;
CREATE POLICY "Platform admins submit national opportunities"
  ON public.campus_opportunities FOR INSERT TO authenticated
  WITH CHECK (
    public.is_platform_admin()
    AND submitted_by = (SELECT auth.uid())
    AND university = 'All Nigerian Universities'
    AND status = 'pending_review'
    AND reviewed_by IS NULL
    AND reviewed_at IS NULL
    AND verification_note IS NULL
  );

COMMENT ON TABLE public.campus_opportunities IS
  'Student opportunities. University-specific submissions are campus-scoped; platform-admin submissions may use the reserved All Nigerian Universities audience and remain private until reviewed and published.';

NOTIFY pgrst, 'reload schema';
COMMIT;

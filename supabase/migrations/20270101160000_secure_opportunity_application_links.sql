-- Application and source links are released only after server-side eligibility checks.
BEGIN;

ALTER TABLE public.campus_opportunities
  ADD COLUMN IF NOT EXISTS has_source_url boolean
  GENERATED ALWAYS AS (source_url IS NOT NULL) STORED;

REVOKE SELECT ON TABLE public.campus_opportunities FROM authenticated;
GRANT SELECT (
  id, submitted_by, university, title, organization, category, summary,
  eligibility, location, deadline, status, verification_note, reviewed_by,
  reviewed_at, created_at, updated_at, starts_at, ends_at, faculty, department,
  expires_at, eligibility_criteria, has_source_url
) ON TABLE public.campus_opportunities TO authenticated;

CREATE OR REPLACE FUNCTION private.normalize_opportunity_match_text(p_value text)
RETURNS text
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
SET search_path = ''
AS $function$
  SELECT regexp_replace(lower(btrim(COALESCE(p_value, ''))), '[^a-z0-9]+', ' ', 'g');
$function$;

CREATE OR REPLACE FUNCTION private.assert_opportunity_text_match(
  p_criteria jsonb,
  p_key text,
  p_candidate text,
  p_label text
)
RETURNS void
LANGUAGE plpgsql
IMMUTABLE
SET search_path = ''
AS $function$
BEGIN
  IF NOT (p_criteria ? p_key) THEN
    RETURN;
  END IF;
  IF p_candidate IS NULL OR btrim(p_candidate) = '' THEN
    RAISE EXCEPTION 'Complete your % in your eligibility profile before opening this application', p_label
      USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1
    FROM jsonb_array_elements_text(p_criteria -> p_key) AS accepted(value)
    WHERE private.normalize_opportunity_match_text(accepted.value)
      = private.normalize_opportunity_match_text(p_candidate)
  ) THEN
    RAISE EXCEPTION 'Your % does not meet this opportunity requirement', p_label
      USING ERRCODE = '42501';
  END IF;
END;
$function$;

REVOKE ALL ON FUNCTION private.normalize_opportunity_match_text(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION private.assert_opportunity_text_match(jsonb,text,text,text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.get_campus_opportunity_links(p_opportunity_id uuid)
RETURNS TABLE(application_url text, source_url text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_is_admin boolean := public.is_platform_admin();
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;
  IF NOT v_is_admin AND NOT EXISTS (
    SELECT 1 FROM public.campus_opportunities o
    WHERE o.id = p_opportunity_id
      AND o.submitted_by = auth.uid()
      AND o.status = 'pending_review'
  ) THEN
    RAISE EXCEPTION 'Only platform admins can review opportunity links' USING ERRCODE = '42501';
  END IF;
  RETURN QUERY
  SELECT o.application_url, o.source_url
  FROM public.campus_opportunities o
  WHERE o.id = p_opportunity_id;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_campus_opportunity_links(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_campus_opportunity_links(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_eligible_campus_opportunity_links(p_opportunity_id uuid)
RETURNS TABLE(application_url text, source_url text)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_today date := (now() AT TIME ZONE 'Africa/Lagos')::date;
  v_opportunity public.campus_opportunities%ROWTYPE;
  v_academic public.profiles%ROWTYPE;
  v_private public.student_eligibility_profiles%ROWTYPE;
  v_criteria jsonb;
  v_age integer;
  v_normalized_cgpa numeric;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_opportunity
  FROM public.campus_opportunities o
  WHERE o.id = p_opportunity_id
    AND o.status = 'published';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Opportunity is unavailable' USING ERRCODE = '42501';
  END IF;

  IF v_opportunity.university <> 'All Nigerian Universities' THEN
    SELECT * INTO v_academic FROM public.profiles p WHERE p.id = v_user_id;
    IF NOT FOUND OR v_academic.university IS DISTINCT FROM v_opportunity.university THEN
      RAISE EXCEPTION 'This opportunity is not available to your university profile' USING ERRCODE = '42501';
    END IF;
  ELSE
    SELECT * INTO v_academic FROM public.profiles p WHERE p.id = v_user_id;
  END IF;

  IF (v_opportunity.deadline IS NOT NULL AND v_opportunity.deadline < v_today)
     OR (v_opportunity.expires_at IS NOT NULL AND v_opportunity.expires_at < v_today)
     OR (v_opportunity.ends_at IS NOT NULL AND v_opportunity.ends_at < now())
     OR (v_opportunity.ends_at IS NULL AND v_opportunity.starts_at IS NOT NULL AND v_opportunity.starts_at < now()) THEN
    RAISE EXCEPTION 'This opportunity has expired or the event has ended' USING ERRCODE = '42501';
  END IF;

  v_criteria := COALESCE(v_opportunity.eligibility_criteria, '{}'::jsonb);
  IF v_criteria = '{}'::jsonb THEN
    RAISE EXCEPTION 'This opportunity has no structured eligibility rules yet' USING ERRCODE = '42501';
  END IF;

  IF v_criteria -> 'open_access' = 'true'::jsonb THEN
    RETURN QUERY SELECT v_opportunity.application_url, v_opportunity.source_url;
    RETURN;
  END IF;

  SELECT * INTO v_private
  FROM public.student_eligibility_profiles p
  WHERE p.user_id = v_user_id;

  PERFORM private.assert_opportunity_text_match(v_criteria, 'nationality_any', v_private.nationality, 'nationality');
  PERFORM private.assert_opportunity_text_match(v_criteria, 'residence_country_any', v_private.residence_country, 'country of residence');
  PERFORM private.assert_opportunity_text_match(v_criteria, 'university_any', v_academic.university, 'university');
  PERFORM private.assert_opportunity_text_match(v_criteria, 'faculty_any', v_private.faculty, 'faculty');
  PERFORM private.assert_opportunity_text_match(v_criteria, 'department_any', v_academic.department, 'department');
  PERFORM private.assert_opportunity_text_match(v_criteria, 'course_any', v_academic.course, 'course');
  PERFORM private.assert_opportunity_text_match(v_criteria, 'level_any', v_academic.level, 'level');
  PERFORM private.assert_opportunity_text_match(v_criteria, 'study_stage_any', v_private.study_stage, 'study stage');
  PERFORM private.assert_opportunity_text_match(v_criteria, 'nysc_status_any', v_private.nysc_status, 'NYSC status');
  PERFORM private.assert_opportunity_text_match(v_criteria, 'enrollment_status_any', v_private.enrollment_status, 'enrollment status');

  IF v_criteria ? 'min_age' OR v_criteria ? 'max_age' THEN
    IF v_private.date_of_birth IS NULL THEN
      RAISE EXCEPTION 'Add your date of birth to complete eligibility screening' USING ERRCODE = '42501';
    END IF;
    v_age := date_part('year', age(v_today, v_private.date_of_birth))::integer;
    IF (v_criteria ? 'min_age' AND v_age < (v_criteria ->> 'min_age')::integer)
       OR (v_criteria ? 'max_age' AND v_age > (v_criteria ->> 'max_age')::integer) THEN
      RAISE EXCEPTION 'Your age does not meet this opportunity requirement' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF v_criteria ? 'min_cgpa' THEN
    IF v_private.cgpa IS NULL OR v_private.cgpa_scale IS NULL OR v_private.cgpa_scale <= 0 THEN
      RAISE EXCEPTION 'Add your CGPA and grading scale to complete eligibility screening' USING ERRCODE = '42501';
    END IF;
    v_normalized_cgpa := (v_private.cgpa / v_private.cgpa_scale) * (v_criteria ->> 'cgpa_scale')::numeric;
    IF v_normalized_cgpa < (v_criteria ->> 'min_cgpa')::numeric THEN
      RAISE EXCEPTION 'Your CGPA does not meet this opportunity requirement' USING ERRCODE = '42501';
    END IF;
  END IF;

  IF v_criteria ? 'graduation_year_min' OR v_criteria ? 'graduation_year_max' THEN
    IF v_private.graduation_year IS NULL THEN
      RAISE EXCEPTION 'Add your graduation year to complete eligibility screening' USING ERRCODE = '42501';
    END IF;
    IF (v_criteria ? 'graduation_year_min' AND v_private.graduation_year < (v_criteria ->> 'graduation_year_min')::integer)
       OR (v_criteria ? 'graduation_year_max' AND v_private.graduation_year > (v_criteria ->> 'graduation_year_max')::integer) THEN
      RAISE EXCEPTION 'Your graduation year does not meet this opportunity requirement' USING ERRCODE = '42501';
    END IF;
  END IF;

  RETURN QUERY SELECT v_opportunity.application_url, v_opportunity.source_url;
END;
$function$;

REVOKE ALL ON FUNCTION public.get_eligible_campus_opportunity_links(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_eligible_campus_opportunity_links(uuid) TO authenticated;

COMMENT ON FUNCTION public.get_eligible_campus_opportunity_links(uuid) IS
  'Server-side gate for opportunity application/source links. Rechecks published state, expiry, university scope and structured student-profile eligibility before releasing URLs.';
COMMENT ON FUNCTION public.get_campus_opportunity_links(uuid) IS
  'Admin-only opportunity link retrieval; submitters may retrieve links only for their own pending submissions.';

NOTIFY pgrst, 'reload schema';
COMMIT;

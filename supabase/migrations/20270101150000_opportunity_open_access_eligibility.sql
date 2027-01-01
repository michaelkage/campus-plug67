-- Allow explicitly organiser-confirmed open-access listings without weakening profile matching.
BEGIN;

CREATE OR REPLACE FUNCTION public.guard_campus_opportunity_review()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
  v_key text;
  v_value jsonb;
  v_array_keys text[] := ARRAY[
    'nationality_any','residence_country_any','university_any','faculty_any',
    'department_any','course_any','level_any','study_stage_any',
    'nysc_status_any','enrollment_status_any','manual_review'
  ];
  v_number_keys text[] := ARRAY[
    'min_age','max_age','min_cgpa','cgpa_scale','graduation_year_min','graduation_year_max'
  ];
  v_allowed_keys text[] := ARRAY[
    'nationality_any','residence_country_any','university_any','faculty_any',
    'department_any','course_any','level_any','study_stage_any',
    'nysc_status_any','enrollment_status_any','manual_review','open_access',
    'min_age','max_age','min_cgpa','cgpa_scale','graduation_year_min','graduation_year_max'
  ];
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD.status <> 'pending_review' AND NOT public.is_platform_admin() THEN
      RAISE EXCEPTION 'Only pending submissions can be edited by their author';
    END IF;
    IF (NEW.submitted_by, NEW.university, NEW.status, NEW.reviewed_by, NEW.reviewed_at, NEW.verification_note, NEW.eligibility_criteria)
       IS DISTINCT FROM
       (OLD.submitted_by, OLD.university, OLD.status, OLD.reviewed_by, OLD.reviewed_at, OLD.verification_note, OLD.eligibility_criteria)
       AND NOT public.is_platform_admin() THEN
      RAISE EXCEPTION 'Only platform admins can change opportunity review fields';
    END IF;
    IF NEW.status IN ('published','rejected','closed','removed') AND public.is_platform_admin() THEN
      NEW.reviewed_at := COALESCE(NEW.reviewed_at, now());
      NEW.reviewed_by := COALESCE(NEW.reviewed_by, (SELECT auth.uid()));
    END IF;
  END IF;

  IF TG_OP = 'INSERT' AND NOT public.is_platform_admin() AND NEW.eligibility_criteria <> '{}'::jsonb THEN
    RAISE EXCEPTION 'Only platform admins can set screening criteria';
  END IF;
  IF NEW.eligibility_criteria IS NULL OR jsonb_typeof(NEW.eligibility_criteria) <> 'object' THEN
    RAISE EXCEPTION 'Eligibility criteria must be a JSON object';
  END IF;
  FOR v_key, v_value IN SELECT key, value FROM jsonb_each(NEW.eligibility_criteria)
  LOOP
    IF NOT (v_key = ANY(v_allowed_keys)) THEN
      RAISE EXCEPTION 'Unsupported eligibility criterion: %', v_key;
    END IF;
    IF v_key = ANY(v_array_keys) AND jsonb_typeof(v_value) <> 'array' THEN
      RAISE EXCEPTION 'Eligibility criterion % must be an array', v_key;
    END IF;
    IF v_key = ANY(v_number_keys) AND jsonb_typeof(v_value) <> 'number' THEN
      RAISE EXCEPTION 'Eligibility criterion % must be numeric', v_key;
    END IF;
    IF v_key = 'open_access' AND jsonb_typeof(v_value) <> 'boolean' THEN
      RAISE EXCEPTION 'open_access must be a boolean';
    END IF;
    IF v_key <> 'manual_review' AND v_key = ANY(v_array_keys) AND jsonb_array_length(v_value) = 0 THEN
      RAISE EXCEPTION 'Eligibility criterion % cannot be an empty array', v_key;
    END IF;
    IF v_key = ANY(v_array_keys) AND EXISTS (
      SELECT 1 FROM jsonb_array_elements(v_value) AS item(value)
      WHERE jsonb_typeof(item.value) <> 'string' OR length(btrim(item.value #>> '{}')) = 0
    ) THEN
      RAISE EXCEPTION 'Eligibility criterion % must contain non-empty strings', v_key;
    END IF;
    IF v_key = 'study_stage_any' AND EXISTS (SELECT 1 FROM jsonb_array_elements_text(v_value) item(value) WHERE item.value NOT IN ('undergraduate','masters','doctoral','recent_graduate')) THEN
      RAISE EXCEPTION 'Unsupported study stage value';
    END IF;
    IF v_key = 'nysc_status_any' AND EXISTS (SELECT 1 FROM jsonb_array_elements_text(v_value) item(value) WHERE item.value NOT IN ('not_started','in_progress','completed','exempted','not_applicable')) THEN
      RAISE EXCEPTION 'Unsupported NYSC status value';
    END IF;
    IF v_key = 'enrollment_status_any' AND EXISTS (SELECT 1 FROM jsonb_array_elements_text(v_value) item(value) WHERE item.value NOT IN ('enrolled','recent_graduate','not_enrolled')) THEN
      RAISE EXCEPTION 'Unsupported enrollment status value';
    END IF;
  END LOOP;

  IF NEW.eligibility_criteria <> '{}'::jsonb AND (NEW.eligibility_criteria - 'manual_review') = '{}'::jsonb THEN
    RAISE EXCEPTION 'At least one profile-matchable eligibility requirement is required';
  END IF;
  IF NEW.eligibility_criteria->>'open_access' = 'true'
     AND (NEW.eligibility_criteria - 'open_access' - 'manual_review') <> '{}'::jsonb THEN
    RAISE EXCEPTION 'Open-access listings cannot also have profile restrictions';
  END IF;
  IF NEW.eligibility_criteria ? 'min_age' AND ((NEW.eligibility_criteria->>'min_age')::numeric NOT BETWEEN 0 AND 120 OR (NEW.eligibility_criteria->>'min_age')::numeric <> trunc((NEW.eligibility_criteria->>'min_age')::numeric)) THEN
    RAISE EXCEPTION 'Minimum age must be between 0 and 120';
  END IF;
  IF NEW.eligibility_criteria ? 'max_age' AND ((NEW.eligibility_criteria->>'max_age')::numeric NOT BETWEEN 0 AND 120 OR (NEW.eligibility_criteria->>'max_age')::numeric <> trunc((NEW.eligibility_criteria->>'max_age')::numeric)) THEN
    RAISE EXCEPTION 'Maximum age must be between 0 and 120';
  END IF;
  IF NEW.eligibility_criteria ? 'min_age' AND NEW.eligibility_criteria ? 'max_age'
     AND (NEW.eligibility_criteria->>'min_age')::numeric > (NEW.eligibility_criteria->>'max_age')::numeric THEN
    RAISE EXCEPTION 'Minimum age cannot exceed maximum age';
  END IF;
  IF NEW.eligibility_criteria ? 'min_cgpa' AND (
    NOT (NEW.eligibility_criteria ? 'cgpa_scale')
    OR (NEW.eligibility_criteria->>'min_cgpa')::numeric < 0
    OR (NEW.eligibility_criteria->>'cgpa_scale')::numeric <= 0
    OR (NEW.eligibility_criteria->>'cgpa_scale')::numeric > 100
    OR (NEW.eligibility_criteria->>'min_cgpa')::numeric > (NEW.eligibility_criteria->>'cgpa_scale')::numeric
  ) THEN
    RAISE EXCEPTION 'A minimum CGPA requires a positive CGPA scale';
  END IF;
  IF NEW.eligibility_criteria ? 'graduation_year_min'
     AND NEW.eligibility_criteria ? 'graduation_year_max'
     AND (NEW.eligibility_criteria->>'graduation_year_min')::integer > (NEW.eligibility_criteria->>'graduation_year_max')::integer THEN
    RAISE EXCEPTION 'Graduation year range is invalid';
  END IF;

  IF NEW.status = 'published' AND (NEW.eligibility IS NULL OR length(btrim(NEW.eligibility)) = 0) THEN
    RAISE EXCEPTION 'Published opportunities must include eligibility requirements';
  END IF;
  IF NEW.status = 'published'
     AND (TG_OP = 'INSERT' OR (TG_OP = 'UPDATE' AND OLD.status IS DISTINCT FROM 'published'))
     AND NEW.eligibility_criteria = '{}'::jsonb THEN
    RAISE EXCEPTION 'Newly published opportunities require structured eligibility criteria';
  END IF;
  IF NEW.expires_at IS NULL AND NEW.deadline IS NOT NULL THEN
    NEW.expires_at := NEW.deadline;
  END IF;
  NEW.updated_at := now();
  RETURN NEW;
END;
$function$;

COMMENT ON COLUMN public.campus_opportunities.eligibility_criteria IS
  'Validated structured criteria consumed by the profile matcher. Empty object means not configured. open_access=true is an explicit organiser-confirmed absence of profile restrictions.';
COMMENT ON TABLE public.student_eligibility_profiles IS
  'Private, student-owned profile attributes used for opportunity matching. Values are self-reported unless independently verified by the opportunity provider.';
NOTIFY pgrst, 'reload schema';
COMMIT;

-- Canonical university identity: directory-backed values only.
INSERT INTO public.institutions(name, slug, country_code, timezone, website_url, is_active)
VALUES ('University of Lagos', 'university-of-lagos', 'NG', 'Africa/Lagos', 'https://unilag.edu.ng', true)
ON CONFLICT (normalized_name) DO UPDATE
SET name = EXCLUDED.name, is_active = true, updated_at = now();

-- Trusted migration context for the narrow legacy label normalization below.
SELECT set_config('request.jwt.claim.role', 'service_role', true);

-- Merge the only existing normalized-name collision in group_chats before
-- canonicalizing the university value. Keep the older cohort and its members.
UPDATE public.group_chat_messages
SET group_id = '32094d04-3bfa-4a1d-a545-501cc65a850c'
WHERE group_id = 'cacf7055-6911-4053-848e-5d24f57a3f4b';

UPDATE public.group_chat_members
SET group_id = '32094d04-3bfa-4a1d-a545-501cc65a850c'
WHERE group_id = 'cacf7055-6911-4053-848e-5d24f57a3f4b';

DELETE FROM public.group_chats
WHERE id = 'cacf7055-6911-4053-848e-5d24f57a3f4b';

UPDATE public.group_chats
SET name = replace(name, 'University Of Lagos', 'University of Lagos')
WHERE id = '32094d04-3bfa-4a1d-a545-501cc65a850c';

CREATE OR REPLACE FUNCTION public.canonicalize_university_value()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE canonical_name text;
BEGIN
  IF NEW.university IS NULL OR btrim(NEW.university) = '' THEN
    NEW.university := NULL;
    RETURN NEW;
  END IF;

  SELECT i.name INTO canonical_name
  FROM public.institutions i
  WHERE i.is_active = true
    AND i.normalized_name = lower(btrim(NEW.university))
  LIMIT 1;

  IF canonical_name IS NULL THEN
    RAISE EXCEPTION 'Unknown university "%". Choose an institution from the Campus Plug directory.', NEW.university
      USING ERRCODE = '23514';
  END IF;

  NEW.university := canonical_name;
  RETURN NEW;
END;
$$;

DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT c.table_name
    FROM information_schema.columns c
    JOIN information_schema.tables t
      ON t.table_schema = c.table_schema AND t.table_name = c.table_name
    WHERE c.table_schema = 'public'
      AND c.column_name = 'university'
      AND t.table_type = 'BASE TABLE'
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS campus_canonical_university ON public.%I', r.table_name);
    EXECUTE format(
      'CREATE TRIGGER campus_canonical_university
       BEFORE INSERT OR UPDATE OF university ON public.%I
       FOR EACH ROW EXECUTE FUNCTION public.canonicalize_university_value()',
      r.table_name
    );
  END LOOP;
END;
$$;

DO $$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT c.table_name
    FROM information_schema.columns c
    JOIN information_schema.tables t
      ON t.table_schema = c.table_schema AND t.table_name = c.table_name
    WHERE c.table_schema = 'public'
      AND c.column_name = 'university'
      AND t.table_type = 'BASE TABLE'
  LOOP
    EXECUTE format(
      'UPDATE public.%I SET university = %L
       WHERE university IS NOT NULL
         AND lower(btrim(university)) = lower(%L)',
      r.table_name, 'University of Lagos', 'University of Lagos'
    );
  END LOOP;
END;
$$;

REVOKE ALL ON FUNCTION public.canonicalize_university_value() FROM PUBLIC, anon, authenticated;

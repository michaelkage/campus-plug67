-- Campus Plug / Department Plug identity bridge and multi-department registry.
-- The existing departmental password remains available as a separate sign-in.
-- A Campus Plug identity is linked only after the user proves both accounts once.

ALTER TABLE public.cp_students
  ADD COLUMN IF NOT EXISTS university text NOT NULL DEFAULT 'University of Lagos',
  ADD COLUMN IF NOT EXISTS campus_plug_user_id uuid,
  ADD COLUMN IF NOT EXISTS campus_plug_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS campus_plug_linked_at timestamptz;

CREATE UNIQUE INDEX IF NOT EXISTS cp_students_campus_plug_user_uidx
  ON public.cp_students(campus_plug_user_id)
  WHERE campus_plug_user_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.cp_departments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  university text NOT NULL,
  faculty text,
  name text NOT NULL CHECK (length(trim(name)) BETWEEN 2 AND 120),
  slug text NOT NULL CHECK (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (university, name),
  UNIQUE (university, slug)
);

-- Preserve all departments already in use before enforcing the registry.
INSERT INTO public.cp_departments (university, name, slug)
SELECT DISTINCT university, department,
       trim(both '-' from regexp_replace(lower(department), '[^a-z0-9]+', '-', 'g'))
FROM public.cp_students
WHERE department IS NOT NULL AND length(trim(department)) >= 2
ON CONFLICT (university, name) DO NOTHING;

-- Initial UNILAG registry, using the programme names already offered by Campus Plug.
INSERT INTO public.cp_departments (university, faculty, name, slug) VALUES
('University of Lagos','Engineering','Agricultural Engineering','agricultural-engineering'),
('University of Lagos','Engineering','Chemical Engineering','chemical-engineering'),
('University of Lagos','Engineering','Civil Engineering','civil-engineering'),
('University of Lagos','Engineering','Computer Engineering','computer-engineering'),
('University of Lagos','Engineering','Electrical/Electronics Engineering','electrical-electronics-engineering'),
('University of Lagos','Engineering','Mechanical Engineering','mechanical-engineering'),
('University of Lagos','Sciences','Biochemistry','biochemistry'),
('University of Lagos','Sciences','Biology','biology'),
('University of Lagos','Sciences','Chemistry','chemistry'),
('University of Lagos','Sciences','Computer Science','computer-science'),
('University of Lagos','Sciences','Industrial Chemistry','industrial-chemistry'),
('University of Lagos','Sciences','Mathematics','mathematics'),
('University of Lagos','Sciences','Microbiology','microbiology'),
('University of Lagos','Sciences','Physics','physics'),
('University of Lagos','Sciences','Statistics','statistics'),
('University of Lagos','Medicine & Health Sciences','Anatomy','anatomy'),
('University of Lagos','Medicine & Health Sciences','Dentistry','dentistry'),
('University of Lagos','Medicine & Health Sciences','Medical Laboratory Science','medical-laboratory-science'),
('University of Lagos','Medicine & Health Sciences','Medicine and Surgery','medicine-and-surgery'),
('University of Lagos','Medicine & Health Sciences','Nursing Science','nursing-science'),
('University of Lagos','Medicine & Health Sciences','Pharmacy','pharmacy'),
('University of Lagos','Medicine & Health Sciences','Physiology','physiology'),
('University of Lagos','Arts & Humanities','English and Literary Studies','english-and-literary-studies'),
('University of Lagos','Arts & Humanities','History','history'),
('University of Lagos','Arts & Humanities','Linguistics','linguistics'),
('University of Lagos','Arts & Humanities','Philosophy','philosophy'),
('University of Lagos','Arts & Humanities','Theatre Arts','theatre-arts'),
('University of Lagos','Arts & Humanities','Fine Arts','fine-arts'),
('University of Lagos','Social Sciences','Economics','economics'),
('University of Lagos','Social Sciences','Geography','geography'),
('University of Lagos','Social Sciences','Political Science','political-science'),
('University of Lagos','Social Sciences','Psychology','psychology'),
('University of Lagos','Social Sciences','Sociology','sociology'),
('University of Lagos','Social Sciences','Mass Communication','mass-communication'),
('University of Lagos','Management Sciences','Accounting','accounting'),
('University of Lagos','Management Sciences','Banking and Finance','banking-and-finance'),
('University of Lagos','Management Sciences','Business Administration','business-administration'),
('University of Lagos','Management Sciences','Finance','finance'),
('University of Lagos','Management Sciences','Insurance','insurance'),
('University of Lagos','Management Sciences','Marketing','marketing'),
('University of Lagos','Management Sciences','Public Administration','public-administration'),
('University of Lagos','Management Sciences','Industrial Relations','industrial-relations'),
('University of Lagos','Education','Adult Education','adult-education'),
('University of Lagos','Education','Education','education'),
('University of Lagos','Education','Guidance and Counselling','guidance-and-counselling'),
('University of Lagos','Environmental Sciences','Architecture','architecture'),
('University of Lagos','Environmental Sciences','Building','building'),
('University of Lagos','Environmental Sciences','Estate Management','estate-management'),
('University of Lagos','Environmental Sciences','Quantity Surveying','quantity-surveying'),
('University of Lagos','Environmental Sciences','Surveying and Geoinformatics','surveying-and-geoinformatics'),
('University of Lagos','Environmental Sciences','Urban and Regional Planning','urban-and-regional-planning'),
('University of Lagos','Agriculture & Food Sciences','Agricultural Economics','agricultural-economics'),
('University of Lagos','Agriculture & Food Sciences','Agriculture','agriculture'),
('University of Lagos','Agriculture & Food Sciences','Fisheries','fisheries'),
('University of Lagos','Agriculture & Food Sciences','Food Science and Technology','food-science-and-technology'),
('University of Lagos','Law','Law','law')
ON CONFLICT (university, name) DO UPDATE
SET faculty = COALESCE(public.cp_departments.faculty, EXCLUDED.faculty),
    is_active = true;

-- Keep the legacy text key for the current API while guaranteeing that each
-- student belongs to a configured department at their university.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'cp_students_university_department_fkey'
      AND conrelid = 'public.cp_students'::regclass
  ) THEN
    ALTER TABLE public.cp_students
      ADD CONSTRAINT cp_students_university_department_fkey
      FOREIGN KEY (university, department)
      REFERENCES public.cp_departments(university, name)
      NOT VALID;
  END IF;
END $$;
ALTER TABLE public.cp_students VALIDATE CONSTRAINT cp_students_university_department_fkey;

ALTER TABLE public.cp_departments ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS cp_departments_no_browser_access ON public.cp_departments;
CREATE POLICY cp_departments_no_browser_access
  ON public.cp_departments FOR ALL TO anon, authenticated
  USING (false) WITH CHECK (false);
DROP POLICY IF EXISTS cp_departments_api_read ON public.cp_departments;
CREATE POLICY cp_departments_api_read
  ON public.cp_departments FOR SELECT TO cp_department_api
  USING (true);

GRANT SELECT ON public.cp_departments TO cp_department_api;
GRANT UPDATE (campus_plug_user_id, campus_plug_enabled, campus_plug_linked_at)
  ON public.cp_students TO cp_department_api;

COMMENT ON COLUMN public.cp_students.campus_plug_user_id IS
  'Verified Supabase Auth UUID linked after proving both the Campus Plug and department credentials.';
COMMENT ON COLUMN public.cp_students.campus_plug_enabled IS
  'Student-controlled opt-in for using the departmental workspace through Campus Plug SSO.';
COMMENT ON TABLE public.cp_departments IS
  'University-scoped department registry used for onboarding and department workspace discovery.';

-- Campus Plug departmental platform. This schema is additive and does not alter
-- Supabase Auth, profiles, wallets, escrow, listings, or existing RLS policies.
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS public.cp_students (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  matric_number text NOT NULL UNIQUE CHECK (matric_number = upper(trim(matric_number)) AND length(matric_number) BETWEEN 5 AND 32),
  full_name text NOT NULL CHECK (length(trim(full_name)) BETWEEN 2 AND 160),
  email text,
  department text NOT NULL,
  programme text,
  level text,
  password_hash text NOT NULL,
  role text NOT NULL DEFAULT 'student' CHECK (role IN ('student','course_rep','assistant_course_rep','class_governor','department_admin')),
  must_change_password boolean NOT NULL DEFAULT true,
  password_changed_at timestamptz,
  is_active boolean NOT NULL DEFAULT true,
  privacy_settings jsonb NOT NULL DEFAULT '{"show_email":false,"show_level":true}'::jsonb,
  last_login_at timestamptz,
  created_by uuid REFERENCES public.cp_students(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cp_students_department_idx ON public.cp_students(department, matric_number);
CREATE INDEX IF NOT EXISTS cp_students_role_idx ON public.cp_students(department, role);

CREATE TABLE IF NOT EXISTS public.cp_attendance_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  department text NOT NULL,
  course_code text NOT NULL,
  title text NOT NULL,
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL CHECK (ends_at > starts_at),
  venue text,
  status text NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled','cancelled','completed')),
  created_by uuid NOT NULL REFERENCES public.cp_students(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cp_attendance_sessions_department_date_idx ON public.cp_attendance_sessions(department,starts_at DESC);

CREATE TABLE IF NOT EXISTS public.cp_attendance_challenges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.cp_attendance_sessions(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.cp_students(id) ON DELETE CASCADE,
  token_hash text NOT NULL,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cp_attendance_challenge_expiry_idx ON public.cp_attendance_challenges(expires_at);
CREATE INDEX IF NOT EXISTS cp_attendance_challenge_student_idx ON public.cp_attendance_challenges(student_id,created_at DESC);

CREATE TABLE IF NOT EXISTS public.cp_attendance_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.cp_attendance_sessions(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.cp_students(id) ON DELETE CASCADE,
  challenge_id uuid NOT NULL REFERENCES public.cp_attendance_challenges(id),
  proof_hash text NOT NULL,
  status text NOT NULL DEFAULT 'present' CHECK (status IN ('present','late','excused','absent')),
  checked_in_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(session_id,student_id)
);
CREATE INDEX IF NOT EXISTS cp_attendance_records_session_idx ON public.cp_attendance_records(session_id,status);

CREATE TABLE IF NOT EXISTS public.cp_department_posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  department text NOT NULL,
  author_id uuid NOT NULL REFERENCES public.cp_students(id),
  kind text NOT NULL CHECK (kind IN ('news','assignment','test_topic','student_update','rumour','resource','alert')),
  title text NOT NULL,
  body text NOT NULL,
  category text,
  source_url text,
  status text NOT NULL DEFAULT 'published' CHECK (status IN ('draft','published','hidden','removed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cp_department_posts_feed_idx ON public.cp_department_posts(department,status,created_at DESC);

CREATE TABLE IF NOT EXISTS public.cp_resources (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  department text NOT NULL,
  title text NOT NULL,
  url text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('drive','pdf','slides','document','video','other')),
  uploaded_by uuid NOT NULL REFERENCES public.cp_students(id),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cp_resources_department_idx ON public.cp_resources(department,is_active,created_at DESC);

CREATE TABLE IF NOT EXISTS public.cp_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id uuid NOT NULL REFERENCES public.cp_students(id),
  target_type text NOT NULL CHECK (target_type IN ('post','message','resource','student')),
  target_id uuid NOT NULL,
  reason text NOT NULL,
  details text,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','reviewing','resolved','dismissed')),
  reviewed_by uuid REFERENCES public.cp_students(id),
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cp_reports_queue_idx ON public.cp_reports(status,created_at);

CREATE TABLE IF NOT EXISTS public.cp_attendance_exports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES public.cp_attendance_sessions(id) ON DELETE CASCADE,
  requested_by uuid NOT NULL REFERENCES public.cp_students(id),
  recipient_email text NOT NULL,
  available_at timestamptz NOT NULL,
  sent_at timestamptz,
  attempts integer NOT NULL DEFAULT 0,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(session_id,recipient_email)
);

-- The API connects with a dedicated database role configured on the server.
-- Browser roles must never be able to read password hashes or mutate attendance.
ALTER TABLE public.cp_students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cp_attendance_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cp_attendance_challenges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cp_attendance_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cp_department_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cp_resources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cp_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cp_attendance_exports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cp_students_no_browser_access ON public.cp_students;
CREATE POLICY cp_students_no_browser_access ON public.cp_students FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
DROP POLICY IF EXISTS cp_sessions_no_browser_access ON public.cp_attendance_sessions;
CREATE POLICY cp_sessions_no_browser_access ON public.cp_attendance_sessions FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
DROP POLICY IF EXISTS cp_challenges_no_browser_access ON public.cp_attendance_challenges;
CREATE POLICY cp_challenges_no_browser_access ON public.cp_attendance_challenges FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
DROP POLICY IF EXISTS cp_records_no_browser_access ON public.cp_attendance_records;
CREATE POLICY cp_records_no_browser_access ON public.cp_attendance_records FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
DROP POLICY IF EXISTS cp_posts_no_browser_access ON public.cp_department_posts;
CREATE POLICY cp_posts_no_browser_access ON public.cp_department_posts FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
DROP POLICY IF EXISTS cp_resources_no_browser_access ON public.cp_resources;
CREATE POLICY cp_resources_no_browser_access ON public.cp_resources FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
DROP POLICY IF EXISTS cp_reports_no_browser_access ON public.cp_reports;
CREATE POLICY cp_reports_no_browser_access ON public.cp_reports FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);
DROP POLICY IF EXISTS cp_exports_no_browser_access ON public.cp_attendance_exports;
CREATE POLICY cp_exports_no_browser_access ON public.cp_attendance_exports FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

COMMENT ON TABLE public.cp_students IS 'Departmental matric-number identity records; password_hash is Argon2id and never exposed to browsers.';
COMMENT ON TABLE public.cp_attendance_challenges IS 'Short-lived single-use attendance challenges issued by the trusted API.';

CREATE TABLE IF NOT EXISTS public.cp_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  department text NOT NULL,
  author_id uuid NOT NULL REFERENCES public.cp_students(id),
  body text NOT NULL DEFAULT '',
  media_url text,
  status text NOT NULL DEFAULT 'published' CHECK (status IN ('published','hidden','removed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (length(trim(body)) > 0 OR media_url IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS cp_messages_feed_idx ON public.cp_messages(department,status,created_at DESC);
ALTER TABLE public.cp_messages ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS cp_messages_no_browser_access ON public.cp_messages;
CREATE POLICY cp_messages_no_browser_access ON public.cp_messages FOR ALL TO anon, authenticated USING (false) WITH CHECK (false);

-- A non-login capability role keeps the API's database permissions limited to
-- departmental tables. Create a separate LOGIN member with a secret password
-- in the Supabase SQL editor before wiring Render's DATABASE_URL.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'cp_department_api') THEN
    CREATE ROLE cp_department_api NOLOGIN;
  END IF;
END
$$;
GRANT USAGE ON SCHEMA public TO cp_department_api;
GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.cp_students,
  public.cp_attendance_sessions,
  public.cp_attendance_challenges,
  public.cp_attendance_records,
  public.cp_department_posts,
  public.cp_resources,
  public.cp_reports,
  public.cp_attendance_exports,
  public.cp_messages
TO cp_department_api;

DROP POLICY IF EXISTS cp_students_api_access ON public.cp_students;
CREATE POLICY cp_students_api_access ON public.cp_students FOR ALL TO cp_department_api USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS cp_sessions_api_access ON public.cp_attendance_sessions;
CREATE POLICY cp_sessions_api_access ON public.cp_attendance_sessions FOR ALL TO cp_department_api USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS cp_challenges_api_access ON public.cp_attendance_challenges;
CREATE POLICY cp_challenges_api_access ON public.cp_attendance_challenges FOR ALL TO cp_department_api USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS cp_records_api_access ON public.cp_attendance_records;
CREATE POLICY cp_records_api_access ON public.cp_attendance_records FOR ALL TO cp_department_api USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS cp_posts_api_access ON public.cp_department_posts;
CREATE POLICY cp_posts_api_access ON public.cp_department_posts FOR ALL TO cp_department_api USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS cp_resources_api_access ON public.cp_resources;
CREATE POLICY cp_resources_api_access ON public.cp_resources FOR ALL TO cp_department_api USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS cp_reports_api_access ON public.cp_reports;
CREATE POLICY cp_reports_api_access ON public.cp_reports FOR ALL TO cp_department_api USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS cp_exports_api_access ON public.cp_attendance_exports;
CREATE POLICY cp_exports_api_access ON public.cp_attendance_exports FOR ALL TO cp_department_api USING (true) WITH CHECK (true);
DROP POLICY IF EXISTS cp_messages_api_access ON public.cp_messages;
CREATE POLICY cp_messages_api_access ON public.cp_messages FOR ALL TO cp_department_api USING (true) WITH CHECK (true);

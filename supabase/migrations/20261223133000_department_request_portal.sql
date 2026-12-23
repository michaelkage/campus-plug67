-- Campus Plug department request portal and privacy boundaries.
CREATE TABLE IF NOT EXISTS public.cp_department_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_id uuid NOT NULL REFERENCES public.cp_students(id) ON DELETE CASCADE,
  department text NOT NULL,
  category text NOT NULL CHECK (category IN ('account','registration','course','attendance','academic','other')),
  subject text NOT NULL CHECK (length(trim(subject)) BETWEEN 5 AND 120),
  description text NOT NULL CHECK (length(trim(description)) BETWEEN 10 AND 4000),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','reviewing','approved','rejected','closed')),
  response text CHECK (response IS NULL OR length(response) <= 4000),
  reviewed_by uuid REFERENCES public.cp_students(id),
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS cp_department_requests_queue_idx
  ON public.cp_department_requests(department,status,created_at DESC);
CREATE INDEX IF NOT EXISTS cp_department_requests_owner_idx
  ON public.cp_department_requests(requester_id,created_at DESC);
ALTER TABLE public.cp_department_requests ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS cp_department_requests_no_browser_access ON public.cp_department_requests;
CREATE POLICY cp_department_requests_no_browser_access
  ON public.cp_department_requests FOR ALL TO anon, authenticated
  USING (false) WITH CHECK (false);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.cp_department_requests TO cp_department_api;
DROP POLICY IF EXISTS cp_department_requests_api_access ON public.cp_department_requests;
CREATE POLICY cp_department_requests_api_access
  ON public.cp_department_requests FOR ALL TO cp_department_api
  USING (true) WITH CHECK (true);
COMMENT ON TABLE public.cp_department_requests IS
  'Student-to-department request portal. Department administrators see request content and status only; requester identity fields are intentionally omitted from admin API responses.';

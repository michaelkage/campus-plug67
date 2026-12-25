-- Department API authentication hardening.
-- A monotonically increasing version lets password changes and role changes
-- revoke every previously issued departmental session immediately.
ALTER TABLE public.cp_students
  ADD COLUMN IF NOT EXISTS auth_version integer NOT NULL DEFAULT 1;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'cp_students_auth_version_positive'
      AND conrelid = 'public.cp_students'::regclass
  ) THEN
    ALTER TABLE public.cp_students
      ADD CONSTRAINT cp_students_auth_version_positive CHECK (auth_version > 0);
  END IF;
END;
$$;

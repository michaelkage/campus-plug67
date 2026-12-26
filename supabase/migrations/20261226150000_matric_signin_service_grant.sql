-- Allow the trusted Edge Function service role to resolve a matric alias
-- to its linked Campus Plug Auth UUID. Only the three lookup columns are exposed.
GRANT SELECT (matric_number, campus_plug_user_id, is_active)
  ON public.cp_students TO service_role;

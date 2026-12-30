-- Provide a service-role-only membership check for privileged Edge Functions.
BEGIN;
CREATE OR REPLACE FUNCTION private.is_platform_admin_for_user(p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM private.platform_admins AS administrator
    WHERE administrator.user_id = p_user_id AND administrator.active = true
  );
$function$;
REVOKE ALL ON FUNCTION private.is_platform_admin_for_user(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION private.is_platform_admin_for_user(uuid) TO service_role;
CREATE OR REPLACE FUNCTION public.is_platform_admin_for_user(p_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog
AS $function$
  SELECT private.is_platform_admin_for_user(p_user_id);
$function$;
REVOKE ALL ON FUNCTION public.is_platform_admin_for_user(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_platform_admin_for_user(uuid) TO service_role;
COMMENT ON FUNCTION public.is_platform_admin_for_user(uuid) IS
  'Service-role-only check for a supplied authenticated user ID; used by privileged Edge Functions after validating the bearer token.';
NOTIFY pgrst, 'reload schema';
COMMIT;

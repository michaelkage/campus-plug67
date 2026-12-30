-- Preserve trusted service-role access to admin-only database operations without restoring JWT metadata trust.
BEGIN;
CREATE OR REPLACE FUNCTION private.is_platform_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
  SELECT
    COALESCE(current_setting('request.jwt.claim.role', true) = 'service_role', false)
    OR EXISTS (
      SELECT 1
      FROM private.platform_admins AS administrator
      WHERE administrator.user_id = (SELECT auth.uid())
        AND administrator.active = true
    );
$function$;
COMMENT ON FUNCTION private.is_platform_admin() IS
  'Returns true for the trusted service-role backend or for the authenticated user recorded as active in the private platform-admin registry. Does not trust user JWT metadata.';
NOTIFY pgrst, 'reload schema';
COMMIT;

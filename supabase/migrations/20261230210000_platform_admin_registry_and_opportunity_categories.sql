-- Replace role-claim-only platform admin checks with a private, operator-managed identity registry.
-- Expand the opportunity feed for jobs and campus/faculty events.
BEGIN;

CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon;
REVOKE CREATE ON SCHEMA private FROM authenticated;
GRANT USAGE ON SCHEMA private TO authenticated, service_role;

CREATE TABLE IF NOT EXISTS private.platform_admins (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  active boolean NOT NULL DEFAULT true,
  granted_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  grant_reason text NOT NULL CHECK (length(btrim(grant_reason)) BETWEEN 10 AND 500),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE private.platform_admins ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE private.platform_admins FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE private.platform_admins TO service_role;

CREATE OR REPLACE FUNCTION private.is_platform_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = pg_catalog
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM private.platform_admins AS administrator
    WHERE administrator.user_id = (SELECT auth.uid())
      AND administrator.active = true
  );
$function$;

REVOKE ALL ON FUNCTION private.is_platform_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.is_platform_admin() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.is_platform_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = pg_catalog
AS $function$
  SELECT private.is_platform_admin();
$function$;

REVOKE ALL ON FUNCTION public.is_platform_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_platform_admin() TO authenticated, service_role;

ALTER TABLE public.campus_opportunities
  DROP CONSTRAINT IF EXISTS campus_opportunities_category_check;

ALTER TABLE public.campus_opportunities
  ADD CONSTRAINT campus_opportunities_category_check
  CHECK (category IN (
    'scholarship', 'fellowship', 'internship', 'graduate_programme', 'job',
    'grant', 'competition', 'event', 'conference', 'workshop', 'volunteering', 'other'
  ));

COMMENT ON TABLE private.platform_admins IS
  'Authoritative platform-admin identity registry. Membership is provisioned only by trusted server/operator access; never by authenticated clients.';
COMMENT ON FUNCTION private.is_platform_admin() IS
  'Private security-definer membership lookup for the authenticated Supabase user.';
COMMENT ON FUNCTION public.is_platform_admin() IS
  'Safe boolean wrapper over the private platform-admin registry; does not trust JWT user metadata.';
COMMENT ON COLUMN private.platform_admins.grant_reason IS
  'Required audit reason recorded by the trusted operator when granting platform-admin access.';

NOTIFY pgrst, 'reload schema';
COMMIT;

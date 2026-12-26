-- Trigger-only guard functions are not application RPCs.
-- PostgreSQL invokes trigger functions through their triggers without granting
-- direct EXECUTE access to API roles.
REVOKE ALL ON FUNCTION public.guard_profile_reputation_fields() FROM PUBLIC,anon,authenticated,service_role;

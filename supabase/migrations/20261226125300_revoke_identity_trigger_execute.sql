-- Trigger functions are invoked by their table triggers, never through RPC.
REVOKE ALL ON FUNCTION public.guard_profile_institution_identity() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sync_allowed_domain_institution() FROM PUBLIC, anon, authenticated;

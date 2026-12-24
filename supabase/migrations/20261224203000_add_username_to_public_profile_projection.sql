-- Keep the public profile projection compatible with public chat identity.
-- Username is a public handle; private profile columns remain excluded.

CREATE OR REPLACE VIEW public.public_profiles
WITH (security_barrier = true, security_invoker = false)
AS
SELECT
  p.id,
  p.full_name,
  p.university,
  p.department,
  p.level,
  p.avatar_url,
  p.bio,
  p.plug_score,
  p.total_sales,
  p.total_earnings,
  p.badges,
  p.is_verified,
  p.created_at,
  p.streak_days,
  p.tier,
  p.course,
  p.username
FROM public.profiles AS p;

ALTER VIEW public.public_profiles OWNER TO postgres;

REVOKE ALL ON TABLE public.public_profiles FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.public_profiles TO anon, authenticated;

-- Official UNILAG email domains, confirmed by the university's own website.
-- Auth email confirmation is still required before a membership is claimed.
INSERT INTO public.allowed_domains(domain, institution_name, active)
VALUES
  ('unilag.edu.ng', 'University of Lagos', true),
  ('live.unilag.edu.ng', 'University of Lagos', true)
ON CONFLICT (domain) DO UPDATE
SET institution_name = EXCLUDED.institution_name,
    active = true;

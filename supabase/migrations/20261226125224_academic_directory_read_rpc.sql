CREATE OR REPLACE FUNCTION public.get_my_academic_directory()
RETURNS TABLE(faculty text, department text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT DISTINCT d.faculty, d.name
  FROM public.cp_departments d
  JOIN public.profiles p ON p.id = auth.uid()
  WHERE auth.uid() IS NOT NULL
    AND d.is_active = true
    AND d.university = p.university
  ORDER BY d.faculty, d.name;
$$;
REVOKE ALL ON FUNCTION public.get_my_academic_directory() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_academic_directory() TO authenticated;

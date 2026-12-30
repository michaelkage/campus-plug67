-- Move academic timetable moderation onto the private platform-admin registry.
BEGIN;
DROP POLICY IF EXISTS "Admins read academic update evidence" ON public.academic_class_update_evidence;
CREATE POLICY "Admins read academic update evidence"
  ON public.academic_class_update_evidence FOR SELECT TO authenticated
  USING (public.is_platform_admin());

DROP POLICY IF EXISTS "Admins insert academic timetable sessions" ON public.academic_class_sessions;
CREATE POLICY "Admins insert academic timetable sessions"
  ON public.academic_class_sessions FOR INSERT TO authenticated
  WITH CHECK (public.is_platform_admin());

DROP POLICY IF EXISTS "Admins update academic timetable sessions" ON public.academic_class_sessions;
CREATE POLICY "Admins update academic timetable sessions"
  ON public.academic_class_sessions FOR UPDATE TO authenticated
  USING (public.is_platform_admin())
  WITH CHECK (public.is_platform_admin());

DROP POLICY IF EXISTS "Admins insert academic update evidence" ON public.academic_class_update_evidence;
CREATE POLICY "Admins insert academic update evidence"
  ON public.academic_class_update_evidence FOR INSERT TO authenticated
  WITH CHECK (public.is_platform_admin());

create or replace function public.save_academic_class_session(
  p_payload jsonb,
  p_source_message text default null,
  p_source_group text default null
)
returns public.academic_class_sessions
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_session public.academic_class_sessions;
  v_id uuid;
  v_university text;
  v_course_code text;
  v_title text;
  v_starts_at timestamptz;
  v_ends_at timestamptz;
begin
  -- Interactive admin publishing requires an authenticated platform admin.
  -- The protected GitHub Actions publisher uses the service-role key stored as a
  -- repository secret; write access to that repository is its authorization boundary.
  if auth.uid() is null and coalesce(auth.jwt() ->> 'role', '') <> 'service_role' then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if auth.uid() is not null and
     not public.is_platform_admin() then
    raise exception 'Platform admin access required' using errcode = '42501';
  end if;

  v_university := nullif(btrim(p_payload ->> 'university'), '');
  v_course_code := upper(nullif(btrim(p_payload ->> 'course_code'), ''));
  v_title := nullif(btrim(p_payload ->> 'title'), '');
  v_starts_at := nullif(p_payload ->> 'starts_at', '')::timestamptz;
  v_ends_at := nullif(p_payload ->> 'ends_at', '')::timestamptz;

  if v_university is null or v_course_code is null or v_title is null or v_starts_at is null then
    raise exception 'University, course code, title and start time are required' using errcode = '22023';
  end if;
  if v_ends_at is not null and v_ends_at <= v_starts_at then
    raise exception 'Class end time must be after its start time' using errcode = '22023';
  end if;
  if p_source_message is not null and length(btrim(p_source_message)) > 12000 then
    raise exception 'Source message exceeds 12000 characters' using errcode = '22023';
  end if;

  v_id := nullif(p_payload ->> 'id', '')::uuid;

  if v_id is null then
    insert into public.academic_class_sessions (
      university, department, programme, level, course_code, title, lecturer,
      starts_at, ends_at, venue, attendance_required, attendance_notes, attendance_url,
      class_url, drive_url, materials_url, status, verification_status,
      created_by, updated_by
    ) values (
      v_university,
      nullif(btrim(p_payload ->> 'department'), ''),
      nullif(btrim(p_payload ->> 'programme'), ''),
      nullif(btrim(p_payload ->> 'level'), ''),
      v_course_code,
      v_title,
      nullif(btrim(p_payload ->> 'lecturer'), ''),
      v_starts_at,
      v_ends_at,
      nullif(btrim(p_payload ->> 'venue'), ''),
      coalesce((p_payload ->> 'attendance_required')::boolean, false),
      nullif(btrim(p_payload ->> 'attendance_notes'), ''),
      nullif(btrim(p_payload ->> 'attendance_url'), ''),
      nullif(btrim(p_payload ->> 'class_url'), ''),
      nullif(btrim(p_payload ->> 'drive_url'), ''),
      nullif(btrim(p_payload ->> 'materials_url'), ''),
      coalesce(nullif(p_payload ->> 'status', ''), 'scheduled'),
      coalesce(nullif(p_payload ->> 'verification_status', ''), 'provisional'),
      auth.uid(),
      auth.uid()
    ) returning * into v_session;
  else
    update public.academic_class_sessions
    set university = v_university,
        department = nullif(btrim(p_payload ->> 'department'), ''),
        programme = nullif(btrim(p_payload ->> 'programme'), ''),
        level = nullif(btrim(p_payload ->> 'level'), ''),
        course_code = v_course_code,
        title = v_title,
        lecturer = nullif(btrim(p_payload ->> 'lecturer'), ''),
        starts_at = v_starts_at,
        ends_at = v_ends_at,
        venue = nullif(btrim(p_payload ->> 'venue'), ''),
        attendance_required = coalesce((p_payload ->> 'attendance_required')::boolean, false),
        attendance_notes = nullif(btrim(p_payload ->> 'attendance_notes'), ''),
        attendance_url = nullif(btrim(p_payload ->> 'attendance_url'), ''),
        class_url = nullif(btrim(p_payload ->> 'class_url'), ''),
        drive_url = nullif(btrim(p_payload ->> 'drive_url'), ''),
        materials_url = nullif(btrim(p_payload ->> 'materials_url'), ''),
        status = coalesce(nullif(p_payload ->> 'status', ''), 'scheduled'),
        verification_status = coalesce(nullif(p_payload ->> 'verification_status', ''), 'provisional'),
        updated_by = auth.uid(),
        updated_at = now()
    where id = v_id
    returning * into v_session;

    if not found then
      raise exception 'Class session not found' using errcode = 'P0002';
    end if;
  end if;

  if nullif(btrim(p_source_message), '') is not null then
    insert into public.academic_class_update_evidence (
      session_id, source_group, source_message, submitted_by
    ) values (
      v_session.id, nullif(btrim(p_source_group), ''), btrim(p_source_message), auth.uid()
    );
  end if;

  return v_session;
end;
$$;
REVOKE ALL ON FUNCTION public.save_academic_class_session(jsonb, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_academic_class_session(jsonb, text, text) TO authenticated, service_role;
COMMENT ON FUNCTION public.save_academic_class_session(jsonb, text, text) IS
  'Creates or updates academic timetable sessions only for registry-backed platform admins or the trusted service-role publisher.';
NOTIFY pgrst, 'reload schema';
COMMIT;

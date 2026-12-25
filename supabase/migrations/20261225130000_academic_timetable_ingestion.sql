-- Academic timetable ingestion and verified class updates.
-- Source chat text is retained separately and is visible only to platform admins.

create schema if not exists app_private;
revoke all on schema app_private from public, anon, authenticated;
grant usage on schema app_private to postgres, service_role;

create table if not exists public.academic_class_sessions (
  id uuid primary key default gen_random_uuid(),
  university text not null,
  department text,
  programme text,
  level text,
  course_code text not null,
  title text not null,
  lecturer text,
  starts_at timestamptz not null,
  ends_at timestamptz,
  venue text,
  attendance_required boolean not null default false,
  attendance_notes text,
  attendance_url text,
  class_url text,
  drive_url text,
  materials_url text,
  status text not null default 'scheduled'
    check (status in ('scheduled', 'cancelled', 'completed')),
  verification_status text not null default 'provisional'
    check (verification_status in ('provisional', 'confirmed')),
  created_by uuid references public.profiles(id) on delete set null,
  updated_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint academic_class_sessions_valid_window
    check (ends_at is null or ends_at > starts_at),
  constraint academic_class_sessions_attendance_url
    check (attendance_url is null or attendance_url ~* '^https?://'),
  constraint academic_class_sessions_class_url
    check (class_url is null or class_url ~* '^https?://'),
  constraint academic_class_sessions_drive_url
    check (drive_url is null or drive_url ~* '^https?://'),
  constraint academic_class_sessions_materials_url
    check (materials_url is null or materials_url ~* '^https?://')
);

create index if not exists academic_class_sessions_university_start_idx
  on public.academic_class_sessions (lower(btrim(university)), starts_at asc)
  where status <> 'cancelled';
create index if not exists academic_class_sessions_course_idx
  on public.academic_class_sessions (university, upper(course_code), starts_at asc);

create table if not exists public.academic_class_update_evidence (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.academic_class_sessions(id) on delete cascade,
  source_group text,
  source_message text not null check (length(btrim(source_message)) between 1 and 12000),
  submitted_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists academic_class_update_evidence_session_idx
  on public.academic_class_update_evidence (session_id, created_at desc);

alter table public.academic_class_sessions enable row level security;
alter table public.academic_class_update_evidence enable row level security;

revoke all on table public.academic_class_sessions from public, anon, authenticated;
revoke all on table public.academic_class_update_evidence from public, anon, authenticated;
grant select, insert, update on public.academic_class_sessions to authenticated;
grant select, insert on public.academic_class_update_evidence to authenticated;

drop policy if exists "Students read university timetable" on public.academic_class_sessions;
create policy "Students read university timetable"
  on public.academic_class_sessions for select to authenticated
  using (
    lower(btrim(university)) = (
      select lower(btrim(p.university)) from public.profiles p where p.id = (select auth.uid())
    )
  );

drop policy if exists "Admins read academic update evidence" on public.academic_class_update_evidence;
create policy "Admins read academic update evidence"
  on public.academic_class_update_evidence for select to authenticated
  using (
    coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') in ('admin', 'platform_admin')
  );

drop policy if exists "Admins insert academic timetable sessions" on public.academic_class_sessions;
create policy "Admins insert academic timetable sessions"
  on public.academic_class_sessions for insert to authenticated
  with check (
    coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') in ('admin', 'platform_admin')
  );

drop policy if exists "Admins update academic timetable sessions" on public.academic_class_sessions;
create policy "Admins update academic timetable sessions"
  on public.academic_class_sessions for update to authenticated
  using (
    coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') in ('admin', 'platform_admin')
  )
  with check (
    coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') in ('admin', 'platform_admin')
  );

drop policy if exists "Admins insert academic update evidence" on public.academic_class_update_evidence;
create policy "Admins insert academic update evidence"
  on public.academic_class_update_evidence for insert to authenticated
  with check (
    coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') in ('admin', 'platform_admin')
  );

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
     coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') not in ('admin', 'platform_admin') then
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

revoke all on function public.save_academic_class_session(jsonb, text, text) from public, anon;
grant execute on function public.save_academic_class_session(jsonb, text, text) to authenticated, service_role;

create or replace function app_private.notify_academic_class_session_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_title text;
  v_body text;
begin
  if auth.uid() is not null and new.updated_by is distinct from auth.uid() then
    raise exception 'Academic timetable changes must be attributed to the authenticated admin' using errcode = '42501';
  elsif auth.uid() is null and coalesce(auth.jwt() ->> 'role', '') <> 'service_role' and session_user <> 'postgres' then
    raise exception 'Academic timetable notification requires an authorized publisher' using errcode = '42501';
  end if;

  if tg_op = 'UPDATE' and
     old.starts_at is not distinct from new.starts_at and
     old.ends_at is not distinct from new.ends_at and
     old.venue is not distinct from new.venue and
     old.attendance_required is not distinct from new.attendance_required and
     old.drive_url is not distinct from new.drive_url and
     old.class_url is not distinct from new.class_url and
     old.status is not distinct from new.status and
     old.verification_status is not distinct from new.verification_status and
     old.title is not distinct from new.title and
     old.university is not distinct from new.university and
     old.course_code is not distinct from new.course_code and
     old.lecturer is not distinct from new.lecturer and
     old.department is not distinct from new.department and
     old.programme is not distinct from new.programme and
     old.level is not distinct from new.level and
     old.attendance_notes is not distinct from new.attendance_notes and
     old.attendance_url is not distinct from new.attendance_url and
     old.materials_url is not distinct from new.materials_url then
    return new;
  end if;

  if new.status = 'cancelled' then
    v_title := new.course_code || ' class cancelled';
  elsif tg_op = 'UPDATE' then
    v_title := new.course_code || ' class updated';
  else
    v_title := new.course_code || ' class scheduled';
  end if;

  v_body := concat_ws(
    ' · ',
    new.title,
    to_char(new.starts_at at time zone 'Africa/Lagos', 'Dy, DD Mon YYYY HH24:MI'),
    nullif(new.venue, ''),
    case when new.attendance_required then 'Attendance required' else null end,
    case when new.verification_status = 'confirmed' then 'Confirmed' else 'Provisional' end
  );

  insert into public.notifications (user_id, type, title, body, data)
  select p.id, 'class_alert', v_title, v_body,
    jsonb_build_object(
      'class_session_id', new.id,
      'course_code', new.course_code,
      'starts_at', new.starts_at,
      'status', new.status,
      'verification_status', new.verification_status,
      'attendance_required', new.attendance_required,
      'attendance_url', new.attendance_url,
      'drive_url', new.drive_url,
      'class_url', new.class_url
    )
  from public.profiles p
  where lower(btrim(p.university)) = lower(btrim(new.university))
    and p.id is distinct from new.updated_by;

  return new;
end;
$$;

drop trigger if exists academic_class_session_notify on public.academic_class_sessions;
drop trigger if exists academic_class_session_notify_update on public.academic_class_sessions;

create trigger academic_class_session_notify
  after insert on public.academic_class_sessions
  for each row execute function app_private.notify_academic_class_session_change();

create trigger academic_class_session_notify_update
  after update of starts_at, ends_at, venue, attendance_required,
    attendance_notes, attendance_url, drive_url, class_url, materials_url, status,
    verification_status, title, university, course_code, lecturer, department, programme, level
  on public.academic_class_sessions
  for each row execute function app_private.notify_academic_class_session_change();

revoke all on function app_private.notify_academic_class_session_change() from public, anon, authenticated;
grant execute on function app_private.notify_academic_class_session_change() to postgres, service_role;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'academic_class_sessions'
  ) then
    alter publication supabase_realtime add table public.academic_class_sessions;
  end if;
end;
$$;

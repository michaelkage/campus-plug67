-- Phase 5: idempotent, university-scoped academic class reminders.
-- Students can opt out through profiles.preferences.classAlerts (default: enabled).

create table if not exists public.academic_class_reminder_deliveries (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.academic_class_sessions(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  reminder_type text not null check (reminder_type in ('class_30m', 'attendance_60m')),
  delivered_at timestamptz not null default now(),
  constraint academic_class_reminder_delivery_once unique (session_id, user_id, reminder_type)
);

create index if not exists academic_class_reminder_deliveries_user_idx
  on public.academic_class_reminder_deliveries(user_id, delivered_at desc);

alter table public.academic_class_reminder_deliveries enable row level security;
revoke all on table public.academic_class_reminder_deliveries from public, anon, authenticated, service_role;

create or replace function public.process_due_academic_class_reminders()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_delivered integer := 0;
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role'
     and session_user not in ('postgres', 'supabase_admin') then
    raise exception 'Academic reminder worker requires service authorization' using errcode = '42501';
  end if;

  with due as (
    select s.id as session_id, p.id as user_id, 'class_30m'::text as reminder_type,
      s.university, s.course_code, s.title, s.starts_at, s.venue,
      s.attendance_required, s.attendance_url
    from public.academic_class_sessions s
    join public.profiles p
      on lower(btrim(p.university)) = lower(btrim(s.university))
    where s.status = 'scheduled'
      and s.starts_at > now() + interval '25 minutes'
      and s.starts_at <= now() + interval '30 minutes'
      and coalesce(p.preferences ->> 'classAlerts', 'true') <> 'false'

    union all

    select s.id, p.id, 'attendance_60m'::text,
      s.university, s.course_code, s.title, s.starts_at, s.venue,
      s.attendance_required, s.attendance_url
    from public.academic_class_sessions s
    join public.profiles p
      on lower(btrim(p.university)) = lower(btrim(s.university))
    where s.status = 'scheduled'
      and s.attendance_required = true
      and s.starts_at > now() + interval '55 minutes'
      and s.starts_at <= now() + interval '60 minutes'
      and coalesce(p.preferences ->> 'classAlerts', 'true') <> 'false'
  ),
  claimed as (
    insert into public.academic_class_reminder_deliveries (
      session_id, user_id, reminder_type
    )
    select session_id, user_id, reminder_type from due
    on conflict (session_id, user_id, reminder_type) do nothing
    returning session_id, user_id, reminder_type
  ),
  inserted as (
    insert into public.notifications (user_id, type, title, body, data)
    select c.user_id,
      'class_alert',
      case
        when c.reminder_type = 'attendance_60m' then c.course_code || ' attendance coming up'
        else c.course_code || ' class in 30 minutes'
      end,
      concat_ws(
        ' · ',
        c.title,
        case when c.reminder_type = 'attendance_60m' then 'Attendance is required in about 1 hour' else 'Your class starts in about 30 minutes' end,
        to_char(c.starts_at at time zone 'Africa/Lagos', 'Dy, DD Mon HH24:MI'),
        nullif(c.venue, '')
      ),
      jsonb_build_object(
        'path', '/timetable',
        'class_session_id', c.session_id,
        'course_code', c.course_code,
        'starts_at', c.starts_at,
        'reminder_type', c.reminder_type,
        'attendance_required', c.attendance_required,
        'attendance_url', c.attendance_url
      )
    from claimed c
    join due d
      on d.session_id = c.session_id
     and d.user_id = c.user_id
     and d.reminder_type = c.reminder_type
    returning id
  )
  select count(*)::integer into v_delivered from inserted;

  return v_delivered;
end;
$$;

revoke all on function public.process_due_academic_class_reminders() from public, anon, authenticated;
grant execute on function public.process_due_academic_class_reminders() to service_role;

create extension if not exists pg_cron with schema extensions;
do $$
declare
  v_job_id bigint;
begin
  select jobid into v_job_id
  from cron.job
  where jobname = 'campus-academic-class-reminders';
  if v_job_id is not null then
    perform cron.unschedule(v_job_id);
  end if;
  perform cron.schedule(
    'campus-academic-class-reminders',
    '*/5 * * * *',
    'select public.process_due_academic_class_reminders();'
  );
end;
$$;

comment on table public.academic_class_reminder_deliveries is
  'Private idempotency ledger preventing duplicate class and attendance reminders.';
comment on function public.process_due_academic_class_reminders() is
  'Service-authorized worker called every five minutes by pg_cron; delivers university-scoped reminders into the in-app notification inbox.';

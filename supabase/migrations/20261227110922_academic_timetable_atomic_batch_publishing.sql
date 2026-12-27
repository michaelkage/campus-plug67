-- Atomic multi-session academic timetable publishing.
-- SECURITY INVOKER delegates authorization to the existing single-session RPC.

create or replace function public.save_academic_class_sessions_batch(
  p_payloads jsonb,
  p_source_message text default null,
  p_source_group text default null
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_item jsonb;
  v_saved public.academic_class_sessions;
  v_results jsonb := '[]'::jsonb;
  v_count integer;
begin
  if p_payloads is null or jsonb_typeof(p_payloads) is distinct from 'array' then
    raise exception 'Batch payload must be a JSON array' using errcode = '22023';
  end if;

  v_count := jsonb_array_length(p_payloads);
  if v_count < 1 or v_count > 30 then
    raise exception 'Provide between 1 and 30 class sessions' using errcode = '22023';
  end if;

  if p_source_message is not null and length(btrim(p_source_message)) > 12000 then
    raise exception 'Source message exceeds 12000 characters' using errcode = '22023';
  end if;

  for v_item in select value from jsonb_array_elements(p_payloads)
  loop
    if jsonb_typeof(v_item) is distinct from 'object' then
      raise exception 'Every batch item must be a JSON object' using errcode = '22023';
    end if;

    v_saved := public.save_academic_class_session(v_item, p_source_message, p_source_group);
    v_results := v_results || jsonb_build_array(to_jsonb(v_saved));
  end loop;

  return v_results;
end;
$$;

revoke all on function public.save_academic_class_sessions_batch(jsonb, text, text) from public, anon;
grant execute on function public.save_academic_class_sessions_batch(jsonb, text, text) to authenticated, service_role;

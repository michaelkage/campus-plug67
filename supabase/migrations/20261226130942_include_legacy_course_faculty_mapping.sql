-- Retain the canonical faculty mapping for previously listed/retired programmes.
CREATE OR REPLACE FUNCTION public.sync_academic_groups_for_user(p_user_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp
AS $function$
DECLARE v_profile public.profiles%ROWTYPE; v_faculty text; v_department_group uuid; v_faculty_group uuid;
BEGIN
  IF p_user_id IS NULL THEN RETURN; END IF;
  SELECT * INTO v_profile FROM public.profiles WHERE id=p_user_id;
  IF NOT FOUND OR NULLIF(BTRIM(v_profile.university),'') IS NULL THEN
    DELETE FROM public.group_chat_members m USING public.group_chats g
    WHERE m.group_id=g.id AND m.user_id=p_user_id AND g.group_scope IN ('department','faculty');
    RETURN;
  END IF;
  SELECT d.faculty INTO v_faculty FROM public.cp_departments d
  WHERE d.university=v_profile.university AND d.name=v_profile.course
  ORDER BY d.is_active DESC,d.faculty LIMIT 1;
  v_department_group:=NULL; v_faculty_group:=NULL;
  IF NULLIF(BTRIM(v_profile.course),'') IS NOT NULL THEN
    INSERT INTO public.group_chats(name,description,university,department,faculty,group_scope,creator_id,is_archived)
    VALUES(v_profile.course||' Department GC','Official automatically managed department/programme group for '||v_profile.course||'.',v_profile.university,v_profile.course,v_faculty,'department',p_user_id,false)
    ON CONFLICT(university,department) WHERE group_scope='department'
    DO UPDATE SET faculty=COALESCE(public.group_chats.faculty,EXCLUDED.faculty)
    RETURNING id INTO v_department_group;
    INSERT INTO public.group_chat_members(group_id,user_id,role) VALUES(v_department_group,p_user_id,'member')
    ON CONFLICT(group_id,user_id) DO NOTHING;
  END IF;
  IF NULLIF(BTRIM(v_faculty),'') IS NOT NULL THEN
    INSERT INTO public.group_chats(name,description,university,department,faculty,group_scope,creator_id,is_archived)
    VALUES(v_faculty||' Faculty GC','Official automatically managed faculty group for '||v_faculty||'.',v_profile.university,NULL,v_faculty,'faculty',p_user_id,false)
    ON CONFLICT(university,faculty) WHERE group_scope='faculty' DO NOTHING RETURNING id INTO v_faculty_group;
    IF v_faculty_group IS NULL THEN
      SELECT id INTO v_faculty_group FROM public.group_chats
      WHERE university=v_profile.university AND faculty=v_faculty AND group_scope='faculty' LIMIT 1;
    END IF;
    INSERT INTO public.group_chat_members(group_id,user_id,role) VALUES(v_faculty_group,p_user_id,'member')
    ON CONFLICT(group_id,user_id) DO NOTHING;
  END IF;
  DELETE FROM public.group_chat_members m USING public.group_chats g
  WHERE m.group_id=g.id AND m.user_id=p_user_id AND g.group_scope IN ('department','faculty')
    AND g.id IS DISTINCT FROM v_department_group AND g.id IS DISTINCT FROM v_faculty_group;
END;
$function$;
REVOKE ALL ON FUNCTION public.sync_academic_groups_for_user(uuid) FROM PUBLIC,anon,authenticated;
DO $block$ DECLARE v_profile record; BEGIN
  FOR v_profile IN SELECT p.id FROM public.profiles p WHERE NULLIF(BTRIM(p.university),'') IS NOT NULL AND NULLIF(BTRIM(p.course),'') IS NOT NULL
  LOOP PERFORM public.sync_academic_groups_for_user(v_profile.id); END LOOP;
END; $block$;
NOTIFY pgrst,'reload schema';
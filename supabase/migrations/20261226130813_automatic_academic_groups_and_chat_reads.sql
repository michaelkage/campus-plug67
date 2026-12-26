-- Automatic academic group membership, member-only visibility, read receipts and private chat media.
BEGIN;
ALTER TABLE public.group_chats
  ADD COLUMN IF NOT EXISTS group_scope text NOT NULL DEFAULT 'legacy',
  ADD COLUMN IF NOT EXISTS faculty text;
ALTER TABLE public.group_chats DROP CONSTRAINT IF EXISTS group_chats_group_scope_check;
ALTER TABLE public.group_chats ADD CONSTRAINT group_chats_group_scope_check
  CHECK (group_scope IN ('legacy','department','faculty'));
CREATE UNIQUE INDEX IF NOT EXISTS group_chats_auto_department_scope_uidx
  ON public.group_chats(university, department) WHERE group_scope = 'department';
CREATE UNIQUE INDEX IF NOT EXISTS group_chats_auto_faculty_scope_uidx
  ON public.group_chats(university, faculty) WHERE group_scope = 'faculty';
CREATE INDEX IF NOT EXISTS group_chat_members_user_group_idx ON public.group_chat_members(user_id, group_id);
CREATE INDEX IF NOT EXISTS group_chat_messages_group_created_idx ON public.group_chat_messages(group_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.sync_academic_groups_for_user(p_user_id uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $function$
DECLARE
  v_profile public.profiles%ROWTYPE;
  v_faculty text;
  v_department_group uuid;
  v_faculty_group uuid;
BEGIN
  IF p_user_id IS NULL THEN RETURN; END IF;
  SELECT * INTO v_profile FROM public.profiles WHERE id = p_user_id;
  IF NOT FOUND OR NULLIF(BTRIM(v_profile.university), '') IS NULL THEN
    DELETE FROM public.group_chat_members m USING public.group_chats g
    WHERE m.group_id = g.id AND m.user_id = p_user_id AND g.group_scope IN ('department','faculty');
    RETURN;
  END IF;
  SELECT d.faculty INTO v_faculty
  FROM public.cp_departments d
  WHERE d.university = v_profile.university AND d.name = v_profile.course AND d.is_active = true
  ORDER BY d.faculty LIMIT 1;
  v_department_group := NULL;
  v_faculty_group := NULL;
  IF NULLIF(BTRIM(v_profile.course), '') IS NOT NULL THEN
    INSERT INTO public.group_chats(name,description,university,department,faculty,group_scope,creator_id,is_archived)
    VALUES(v_profile.course || ' Department GC','Official automatically managed department/programme group for ' || v_profile.course || '.',v_profile.university,v_profile.course,v_faculty,'department',p_user_id,false)
    ON CONFLICT (university,department) WHERE group_scope='department'
    DO UPDATE SET faculty=COALESCE(public.group_chats.faculty,EXCLUDED.faculty)
    RETURNING id INTO v_department_group;
    INSERT INTO public.group_chat_members(group_id,user_id,role)
    VALUES(v_department_group,p_user_id,'member') ON CONFLICT(group_id,user_id) DO NOTHING;
  END IF;
  IF NULLIF(BTRIM(v_faculty), '') IS NOT NULL THEN
    INSERT INTO public.group_chats(name,description,university,department,faculty,group_scope,creator_id,is_archived)
    VALUES(v_faculty || ' Faculty GC','Official automatically managed faculty group for ' || v_faculty || '.',v_profile.university,NULL,v_faculty,'faculty',p_user_id,false)
    ON CONFLICT (university,faculty) WHERE group_scope='faculty' DO NOTHING
    RETURNING id INTO v_faculty_group;
    IF v_faculty_group IS NULL THEN
      SELECT id INTO v_faculty_group FROM public.group_chats
      WHERE university=v_profile.university AND faculty=v_faculty AND group_scope='faculty' LIMIT 1;
    END IF;
    INSERT INTO public.group_chat_members(group_id,user_id,role)
    VALUES(v_faculty_group,p_user_id,'member') ON CONFLICT(group_id,user_id) DO NOTHING;
  END IF;
  DELETE FROM public.group_chat_members m USING public.group_chats g
  WHERE m.group_id=g.id AND m.user_id=p_user_id AND g.group_scope IN ('department','faculty')
    AND g.id IS DISTINCT FROM v_department_group AND g.id IS DISTINCT FROM v_faculty_group;
END;
$function$;
REVOKE ALL ON FUNCTION public.sync_academic_groups_for_user(uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.profiles_sync_academic_groups_trigger()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp
AS $function$
BEGIN
  PERFORM public.sync_academic_groups_for_user(NEW.id);
  RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION public.profiles_sync_academic_groups_trigger() FROM PUBLIC, anon, authenticated;
DROP TRIGGER IF EXISTS profiles_sync_academic_groups_insert ON public.profiles;
CREATE TRIGGER profiles_sync_academic_groups_insert AFTER INSERT ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.profiles_sync_academic_groups_trigger();
DROP TRIGGER IF EXISTS profiles_sync_academic_groups_update ON public.profiles;
CREATE TRIGGER profiles_sync_academic_groups_update AFTER UPDATE OF university,course ON public.profiles
FOR EACH ROW WHEN (OLD.university IS DISTINCT FROM NEW.university OR OLD.course IS DISTINCT FROM NEW.course)
EXECUTE FUNCTION public.profiles_sync_academic_groups_trigger();

DROP POLICY IF EXISTS "Group chats visible to matching department" ON public.group_chats;
DROP POLICY IF EXISTS "Group chats visible to university" ON public.group_chats;
DROP POLICY IF EXISTS "Members read matching department messages" ON public.group_chat_messages;
DROP POLICY IF EXISTS "Members send matching department messages" ON public.group_chat_messages;
CREATE POLICY "Members see only joined groups" ON public.group_chats FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.group_chat_members m WHERE m.group_id=group_chats.id AND m.user_id=(SELECT auth.uid())));
CREATE POLICY "Members read joined group messages" ON public.group_chat_messages FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.group_chat_members m WHERE m.group_id=group_chat_messages.group_id AND m.user_id=(SELECT auth.uid())));
CREATE POLICY "Members send to joined groups" ON public.group_chat_messages FOR INSERT TO authenticated
WITH CHECK (sender_id=(SELECT auth.uid()) AND EXISTS (
  SELECT 1 FROM public.group_chat_members m WHERE m.group_id=group_chat_messages.group_id AND m.user_id=(SELECT auth.uid())
));

CREATE TABLE IF NOT EXISTS public.group_chat_message_reads(
  message_id uuid NOT NULL REFERENCES public.group_chat_messages(id) ON DELETE CASCADE,
  group_id uuid NOT NULL REFERENCES public.group_chats(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  read_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(message_id,user_id)
);
CREATE INDEX IF NOT EXISTS group_chat_reads_group_user_idx ON public.group_chat_message_reads(group_id,user_id,read_at DESC);
ALTER TABLE public.group_chat_message_reads ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.group_chat_message_reads TO authenticated;
DROP POLICY IF EXISTS "Group members read message receipts" ON public.group_chat_message_reads;
CREATE POLICY "Group members read message receipts" ON public.group_chat_message_reads FOR SELECT TO authenticated
USING (EXISTS (SELECT 1 FROM public.group_chat_members m WHERE m.group_id=group_chat_message_reads.group_id AND m.user_id=(SELECT auth.uid())));

CREATE OR REPLACE FUNCTION public.mark_group_chat_read(p_group_id uuid)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path=public,pg_temp
AS $function$
DECLARE v_user_id uuid := auth.uid(); v_count integer := 0;
BEGIN
  IF v_user_id IS NULL THEN RAISE EXCEPTION 'Authentication required'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.group_chat_members m WHERE m.group_id=p_group_id AND m.user_id=v_user_id)
    THEN RAISE EXCEPTION 'You are not a member of this group'; END IF;
  INSERT INTO public.group_chat_message_reads(message_id,group_id,user_id)
  SELECT msg.id,msg.group_id,v_user_id FROM public.group_chat_messages msg
  WHERE msg.group_id=p_group_id AND msg.sender_id<>v_user_id
  ON CONFLICT(message_id,user_id) DO NOTHING;
  GET DIAGNOSTICS v_count=ROW_COUNT;
  RETURN v_count;
END;
$function$;
REVOKE ALL ON FUNCTION public.mark_group_chat_read(uuid) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.mark_group_chat_read(uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_my_group_unread_counts()
RETURNS TABLE(group_id uuid,unread_count bigint)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=public
AS $function$
  SELECT m.group_id,count(msg.id)::bigint
  FROM public.group_chat_members m
  JOIN public.group_chat_messages msg ON msg.group_id=m.group_id
  LEFT JOIN public.group_chat_message_reads r ON r.message_id=msg.id AND r.user_id=(SELECT auth.uid())
  WHERE m.user_id=(SELECT auth.uid()) AND msg.sender_id<>(SELECT auth.uid()) AND r.message_id IS NULL
  GROUP BY m.group_id;
$function$;
REVOKE ALL ON FUNCTION public.get_my_group_unread_counts() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_my_group_unread_counts() TO authenticated;

INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES('campus-chat-media','campus-chat-media',false,16777216,
 ARRAY['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm','video/quicktime'])
ON CONFLICT(id) DO UPDATE SET public=false,file_size_limit=16777216,allowed_mime_types=EXCLUDED.allowed_mime_types;
DROP POLICY IF EXISTS "Campus chat media members can read" ON storage.objects;
CREATE POLICY "Campus chat media members can read" ON storage.objects FOR SELECT TO authenticated
USING(bucket_id='campus-chat-media' AND EXISTS(
 SELECT 1 FROM public.group_chat_members m
 WHERE m.group_id::text=(storage.foldername(name))[1] AND m.user_id=(SELECT auth.uid())
));
DROP POLICY IF EXISTS "Campus chat media members can upload" ON storage.objects;
CREATE POLICY "Campus chat media members can upload" ON storage.objects FOR INSERT TO authenticated
WITH CHECK(bucket_id='campus-chat-media' AND (storage.foldername(name))[2]=(SELECT auth.uid())::text AND EXISTS(
 SELECT 1 FROM public.group_chat_members m
 WHERE m.group_id::text=(storage.foldername(name))[1] AND m.user_id=(SELECT auth.uid())
));
DROP POLICY IF EXISTS "Campus chat media owners can delete" ON storage.objects;
CREATE POLICY "Campus chat media owners can delete" ON storage.objects FOR DELETE TO authenticated
USING(bucket_id='campus-chat-media' AND (storage.foldername(name))[2]=(SELECT auth.uid())::text);

DO $block$ DECLARE v_profile record; BEGIN
  FOR v_profile IN SELECT p.id FROM public.profiles p
    WHERE NULLIF(BTRIM(p.university),'') IS NOT NULL AND NULLIF(BTRIM(p.course),'') IS NOT NULL
  LOOP PERFORM public.sync_academic_groups_for_user(v_profile.id); END LOOP;
END; $block$;

DO $block$ BEGIN
  IF NOT EXISTS(SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='group_chat_message_reads')
  THEN ALTER PUBLICATION supabase_realtime ADD TABLE public.group_chat_message_reads; END IF;
END; $block$;
NOTIFY pgrst,'reload schema';
COMMIT;

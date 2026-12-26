-- Secure sender-only edit/delete window for automatic academic group chats.
BEGIN;

ALTER TABLE public.group_chat_messages
  ADD COLUMN IF NOT EXISTS edited_at timestamptz,
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz;

-- The chat composer already stores photo/video messages as image/video.
-- Allow those types at the database boundary so media sends and forwards work.
ALTER TABLE public.group_chat_messages
  DROP CONSTRAINT IF EXISTS group_chat_messages_message_type_check;
ALTER TABLE public.group_chat_messages
  ADD CONSTRAINT group_chat_messages_message_type_check
  CHECK (message_type = ANY (ARRAY['text','poll','prompt','resource','announcement','image','video'])) NOT VALID;
ALTER TABLE public.group_chat_messages
  VALIDATE CONSTRAINT group_chat_messages_message_type_check;

CREATE OR REPLACE FUNCTION public.guard_group_chat_message_update()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
BEGIN
  IF v_user_id IS NULL OR OLD.sender_id IS DISTINCT FROM v_user_id THEN
    RAISE EXCEPTION 'Only the message author can change this message';
  END IF;
  IF OLD.created_at IS NULL OR OLD.created_at < now() - interval '60 seconds' THEN
    RAISE EXCEPTION 'The 60-second message edit window has expired';
  END IF;
  IF OLD.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'Deleted messages cannot be changed';
  END IF;
  IF NEW.id IS DISTINCT FROM OLD.id
    OR NEW.group_id IS DISTINCT FROM OLD.group_id
    OR NEW.sender_id IS DISTINCT FROM OLD.sender_id
    OR NEW.message_type IS DISTINCT FROM OLD.message_type
    OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Message identity and destination are immutable';
  END IF;

  IF NEW.deleted_at IS NOT DISTINCT FROM OLD.deleted_at
     AND NEW.body IS DISTINCT FROM OLD.body THEN
    IF NEW.body = '[Message deleted]' THEN
      RAISE EXCEPTION 'Use the delete action to remove a message';
    END IF;
    NEW.edited_at := now();
    NEW.deleted_at := OLD.deleted_at;
    NEW.metadata := OLD.metadata;
    RETURN NEW;
  END IF;

  IF OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL THEN
    IF NEW.body IS DISTINCT FROM '[Message deleted]' THEN
      RAISE EXCEPTION 'Deleted messages must use the deleted-message placeholder';
    END IF;
    NEW.deleted_at := now();
    NEW.edited_at := OLD.edited_at;
    NEW.metadata := COALESCE(OLD.metadata, '{}'::jsonb) - 'storage_path';
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Unsupported group message update';
END;
$function$;

DROP TRIGGER IF EXISTS group_chat_message_update_guard ON public.group_chat_messages;
CREATE TRIGGER group_chat_message_update_guard
BEFORE UPDATE ON public.group_chat_messages
FOR EACH ROW EXECUTE FUNCTION public.guard_group_chat_message_update();

DROP POLICY IF EXISTS "Authors update recent group messages" ON public.group_chat_messages;
CREATE POLICY "Authors update recent group messages"
ON public.group_chat_messages
FOR UPDATE TO authenticated
USING (
  sender_id = (SELECT auth.uid())
  AND created_at >= now() - interval '60 seconds'
  AND deleted_at IS NULL
  AND EXISTS (
    SELECT 1 FROM public.group_chat_members m
    WHERE m.group_id = group_chat_messages.group_id
      AND m.user_id = (SELECT auth.uid())
  )
)
WITH CHECK (
  sender_id = (SELECT auth.uid())
  AND EXISTS (
    SELECT 1 FROM public.group_chat_members m
    WHERE m.group_id = group_chat_messages.group_id
      AND m.user_id = (SELECT auth.uid())
  )
);

GRANT UPDATE (body, deleted_at) ON public.group_chat_messages TO authenticated;

CREATE OR REPLACE FUNCTION public.get_my_group_unread_counts()
RETURNS TABLE(group_id uuid,unread_count bigint)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path=public
AS $function$
  SELECT m.group_id,count(msg.id)::bigint
  FROM public.group_chat_members m
  JOIN public.group_chat_messages msg ON msg.group_id=m.group_id
  LEFT JOIN public.group_chat_message_reads r ON r.message_id=msg.id AND r.user_id=(SELECT auth.uid())
  WHERE m.user_id=(SELECT auth.uid())
    AND msg.sender_id<>(SELECT auth.uid())
    AND msg.deleted_at IS NULL
    AND r.message_id IS NULL
  GROUP BY m.group_id;
$function$;
REVOKE ALL ON FUNCTION public.get_my_group_unread_counts() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_my_group_unread_counts() TO authenticated;

NOTIFY pgrst,'reload schema';
COMMIT;

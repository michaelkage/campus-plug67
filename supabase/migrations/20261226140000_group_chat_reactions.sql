-- Group chat reactions with membership-scoped access and realtime delivery.
BEGIN;
CREATE TABLE IF NOT EXISTS public.group_chat_message_reactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  message_id uuid NOT NULL REFERENCES public.group_chat_messages(id) ON DELETE CASCADE,
  group_id uuid NOT NULL REFERENCES public.group_chats(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  emoji text NOT NULL CHECK (emoji IN ('👍','❤️','😂','🔥')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT group_chat_message_reactions_once UNIQUE(message_id,user_id,emoji)
);
CREATE INDEX IF NOT EXISTS group_chat_message_reactions_group_message_idx
  ON public.group_chat_message_reactions(group_id,message_id);
ALTER TABLE public.group_chat_message_reactions ENABLE ROW LEVEL SECURITY;
GRANT SELECT,INSERT,DELETE ON public.group_chat_message_reactions TO authenticated;
DROP POLICY IF EXISTS "Members read group message reactions" ON public.group_chat_message_reactions;
CREATE POLICY "Members read group message reactions" ON public.group_chat_message_reactions
  FOR SELECT TO authenticated
  USING (EXISTS (
    SELECT 1 FROM public.group_chat_members m
    WHERE m.group_id=group_chat_message_reactions.group_id AND m.user_id=(SELECT auth.uid())
  ));
DROP POLICY IF EXISTS "Members add own group message reactions" ON public.group_chat_message_reactions;
CREATE POLICY "Members add own group message reactions" ON public.group_chat_message_reactions
  FOR INSERT TO authenticated
  WITH CHECK (
    user_id=(SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.group_chat_members m
      WHERE m.group_id=group_chat_message_reactions.group_id AND m.user_id=(SELECT auth.uid())
    )
    AND EXISTS (
      SELECT 1 FROM public.group_chat_messages msg
      WHERE msg.id=group_chat_message_reactions.message_id
        AND msg.group_id=group_chat_message_reactions.group_id
    )
  );
DROP POLICY IF EXISTS "Members remove own group message reactions" ON public.group_chat_message_reactions;
CREATE POLICY "Members remove own group message reactions" ON public.group_chat_message_reactions
  FOR DELETE TO authenticated
  USING (
    user_id=(SELECT auth.uid())
    AND EXISTS (
      SELECT 1 FROM public.group_chat_members m
      WHERE m.group_id=group_chat_message_reactions.group_id AND m.user_id=(SELECT auth.uid())
    )
  );
DO $block$ BEGIN
  IF NOT EXISTS(SELECT 1 FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='group_chat_message_reactions')
  THEN ALTER PUBLICATION supabase_realtime ADD TABLE public.group_chat_message_reactions; END IF;
END; $block$;
NOTIFY pgrst,'reload schema';
COMMIT;

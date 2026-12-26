-- Align the academic group chat message-type constraint with the photo/video composer.
BEGIN;

ALTER TABLE public.group_chat_messages
  DROP CONSTRAINT IF EXISTS group_chat_messages_message_type_check;
ALTER TABLE public.group_chat_messages
  ADD CONSTRAINT group_chat_messages_message_type_check
  CHECK (message_type = ANY (ARRAY['text','poll','prompt','resource','announcement','image','video'])) NOT VALID;
ALTER TABLE public.group_chat_messages
  VALIDATE CONSTRAINT group_chat_messages_message_type_check;

NOTIFY pgrst,'reload schema';
COMMIT;

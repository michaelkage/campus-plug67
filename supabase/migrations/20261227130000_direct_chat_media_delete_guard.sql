-- Tighten direct-chat soft deletion for messages with private media.
-- Authenticated users may clear attachment metadata only as part of the
-- sender-owned, 60-second soft-delete transition.
BEGIN;

REVOKE UPDATE ON TABLE public.messages FROM authenticated;
GRANT UPDATE (read, content, media_path, media_mime_type, media_file_name, media_size_bytes)
  ON TABLE public.messages TO authenticated;

CREATE OR REPLACE FUNCTION public.messages_guard_immutable()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $function$
DECLARE
  actor_id uuid := (SELECT auth.uid());
  deleting boolean := NEW.content = '[Message deleted]' OR NEW.body = '[Message deleted]';
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id
    OR NEW.sender_id IS DISTINCT FROM OLD.sender_id
    OR NEW.receiver_id IS DISTINCT FROM OLD.receiver_id
    OR NEW.listing_id IS DISTINCT FROM OLD.listing_id
    OR NEW.transaction_id IS DISTINCT FROM OLD.transaction_id
    OR NEW.created_at IS DISTINCT FROM OLD.created_at
  THEN
    RAISE EXCEPTION 'messages: participants, identity and message linkage are immutable';
  END IF;

  IF OLD.read IS DISTINCT FROM NEW.read THEN
    IF actor_id IS DISTINCT FROM OLD.receiver_id
      OR OLD.read IS DISTINCT FROM false
      OR NEW.read IS DISTINCT FROM true
    THEN
      RAISE EXCEPTION 'messages: only the receiver can mark an unread message as read';
    END IF;
  END IF;

  IF OLD.content IS DISTINCT FROM NEW.content
    OR OLD.body IS DISTINCT FROM NEW.body
    OR OLD.deleted_at IS DISTINCT FROM NEW.deleted_at
    OR OLD.media_path IS DISTINCT FROM NEW.media_path
    OR OLD.media_mime_type IS DISTINCT FROM NEW.media_mime_type
    OR OLD.media_file_name IS DISTINCT FROM NEW.media_file_name
    OR OLD.media_size_bytes IS DISTINCT FROM NEW.media_size_bytes
  THEN
    IF actor_id IS DISTINCT FROM OLD.sender_id
      OR COALESCE(OLD.is_system_msg, false)
      OR OLD.deleted_at IS NOT NULL
    THEN
      RAISE EXCEPTION 'messages: only the sender can edit or delete their own active message';
    END IF;

    IF deleting THEN
      IF now() > OLD.created_at + interval '60 seconds' THEN
        RAISE EXCEPTION 'messages: deletion is limited to 60 seconds after sending';
      END IF;
      IF NEW.content IS DISTINCT FROM '[Message deleted]' THEN
        RAISE EXCEPTION 'messages: deletion requires the deleted-message placeholder';
      END IF;
      NEW.content := '[Message deleted]';
      NEW.body := '[Message deleted]';
      NEW.deleted_at := COALESCE(OLD.deleted_at, now());
      -- Never allow a client to replace media while deleting. The only
      -- permitted attachment mutation is clearing all private-media metadata.
      IF NEW.media_path IS NOT NULL
        OR NEW.media_mime_type IS NOT NULL
        OR NEW.media_file_name IS NOT NULL
        OR NEW.media_size_bytes IS NOT NULL
      THEN
        RAISE EXCEPTION 'messages: deleted attachments must be cleared';
      END IF;
      RETURN NEW;
    END IF;

    IF OLD.content IS DISTINCT FROM NEW.content
      OR OLD.body IS DISTINCT FROM NEW.body
    THEN
      IF now() > OLD.created_at + interval '60 seconds'
        OR NULLIF(BTRIM(NEW.content), '') IS NULL
        OR NEW.deleted_at IS DISTINCT FROM OLD.deleted_at
        OR NEW.media_path IS DISTINCT FROM OLD.media_path
        OR NEW.media_mime_type IS DISTINCT FROM OLD.media_mime_type
        OR NEW.media_file_name IS DISTINCT FROM OLD.media_file_name
        OR NEW.media_size_bytes IS DISTINCT FROM OLD.media_size_bytes
      THEN
        RAISE EXCEPTION 'messages: edits are limited to 60 seconds and cannot alter attachments';
      END IF;
      NEW.body := NEW.content;
      RETURN NEW;
    END IF;

    RAISE EXCEPTION 'messages: unsupported metadata mutation';
  END IF;

  RETURN NEW;
END;
$function$;

NOTIFY pgrst, 'reload schema';
COMMIT;

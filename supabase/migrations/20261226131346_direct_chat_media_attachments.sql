-- Private photo/video attachments for one-to-one conversations.
BEGIN;
ALTER TABLE public.messages
  ADD COLUMN IF NOT EXISTS media_path text,
  ADD COLUMN IF NOT EXISTS media_mime_type text,
  ADD COLUMN IF NOT EXISTS media_file_name text,
  ADD COLUMN IF NOT EXISTS media_size_bytes bigint;
ALTER TABLE public.messages DROP CONSTRAINT IF EXISTS messages_media_size_bytes_check;
ALTER TABLE public.messages ADD CONSTRAINT messages_media_size_bytes_check
  CHECK (media_size_bytes IS NULL OR media_size_bytes BETWEEN 0 AND 16777216);
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES('campus-direct-chat-media','campus-direct-chat-media',false,16777216,
 ARRAY['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm','video/quicktime'])
ON CONFLICT(id) DO UPDATE SET public=false,file_size_limit=16777216,allowed_mime_types=EXCLUDED.allowed_mime_types;
DROP POLICY IF EXISTS "Direct chat participants can read media" ON storage.objects;
CREATE POLICY "Direct chat participants can read media" ON storage.objects FOR SELECT TO authenticated
USING(bucket_id='campus-direct-chat-media' AND (
 (storage.foldername(name))[1]=(SELECT auth.uid())::text
 OR (storage.foldername(name))[2]=(SELECT auth.uid())::text
));
DROP POLICY IF EXISTS "Direct chat senders can upload media" ON storage.objects;
CREATE POLICY "Direct chat senders can upload media" ON storage.objects FOR INSERT TO authenticated
WITH CHECK(bucket_id='campus-direct-chat-media'
 AND (storage.foldername(name))[1]=(SELECT auth.uid())::text
 AND (storage.foldername(name))[2] IS NOT NULL
);
DROP POLICY IF EXISTS "Direct chat senders can delete media" ON storage.objects;
CREATE POLICY "Direct chat senders can delete media" ON storage.objects FOR DELETE TO authenticated
USING(bucket_id='campus-direct-chat-media' AND (storage.foldername(name))[1]=(SELECT auth.uid())::text);
NOTIFY pgrst,'reload schema';
COMMIT;

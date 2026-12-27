BEGIN;

SELECT plan(12);

SELECT ok(
  NOT has_table_privilege('authenticated','public.messages','UPDATE'),
  'Authenticated users do not have broad message UPDATE privilege'
);
SELECT ok(
  has_column_privilege('authenticated','public.messages','content','UPDATE'),
  'Authenticated users can update message content'
);
SELECT ok(
  has_column_privilege('authenticated','public.messages','media_path','UPDATE'),
  'Authenticated users can update the media path only for guarded deletion'
);
SELECT ok(
  NOT has_column_privilege('authenticated','public.messages','deleted_at','UPDATE'),
  'Authenticated users cannot directly set deletion timestamps'
);

INSERT INTO auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) VALUES
  ('f4100000-0000-4000-8000-000000000001', 'authenticated', 'authenticated', 'chat-media-sender@test.invalid', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now()),
  ('f4100000-0000-4000-8000-000000000002', 'authenticated', 'authenticated', 'chat-media-receiver@test.invalid', '', now(), '{}'::jsonb, '{}'::jsonb, now(), now());

INSERT INTO public.messages (
  id, sender_id, receiver_id, body, content, message_type, read,
  media_path, media_mime_type, media_file_name, media_size_bytes, created_at
) VALUES
  ('f5100000-0000-4000-8000-000000000001',
   'f4100000-0000-4000-8000-000000000001',
   'f4100000-0000-4000-8000-000000000002',
   'Original body', 'Original body', 'image', false,
   'f4100000-0000-4000-8000-000000000001/f4100000-0000-4000-8000-000000000002/photo.jpg',
   'image/jpeg', 'photo.jpg', 1234, now()),
  ('f5100000-0000-4000-8000-000000000002',
   'f4100000-0000-4000-8000-000000000001',
   'f4100000-0000-4000-8000-000000000002',
   'Expired body', 'Expired body', 'text', false,
   NULL, NULL, NULL, NULL, now() - interval '61 seconds');


SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub', 'f4100000-0000-4000-8000-000000000001', true);

SELECT lives_ok(
  $$UPDATE public.messages SET content = 'Edited body'
      WHERE id = 'f5100000-0000-4000-8000-000000000001' RETURNING id$$,
  'The sender can edit a message inside the 60-second window'
);
SELECT is(
  (SELECT body FROM public.messages WHERE id = 'f5100000-0000-4000-8000-000000000001'),
  'Edited body',
  'The legacy body column stays synchronized with edited content'
);

SELECT throws_ok(
  $$UPDATE public.messages SET content = '[Message deleted]'
      WHERE id = 'f5100000-0000-4000-8000-000000000002'$$,
  'P0001',
  'messages: deletion is limited to 60 seconds after sending',
  'The sender cannot soft-delete an expired message'
);

SELECT lives_ok(
  $$UPDATE public.messages
       SET content = '[Message deleted]',
           media_path = NULL,
           media_mime_type = NULL,
           media_file_name = NULL,
           media_size_bytes = NULL
     WHERE id = 'f5100000-0000-4000-8000-000000000001'
     RETURNING id$$,
  'The sender can soft-delete a message and clear its private attachment metadata'
);

SELECT is(
  (SELECT media_path IS NULL AND media_mime_type IS NULL
          AND media_file_name IS NULL AND media_size_bytes IS NULL
          AND deleted_at IS NOT NULL AND body = '[Message deleted]'
     FROM public.messages WHERE id = 'f5100000-0000-4000-8000-000000000001'),
  true,
  'Soft deletion atomically clears media metadata and preserves the placeholder'
);

SELECT throws_ok(
  $$UPDATE public.messages SET media_path = 'forged/path.jpg'
      WHERE id = 'f5100000-0000-4000-8000-000000000001'$$,
  'P0001',
  'messages: only the sender can edit or delete their own active message',
  'A deleted message cannot be edited or have media metadata restored'
);

SELECT set_config('request.jwt.claim.sub', 'f4100000-0000-4000-8000-000000000002', true);
SELECT throws_ok(
  $$UPDATE public.messages SET content = 'Receiver forged edit'
      WHERE id = 'f5100000-0000-4000-8000-000000000002'$$,
  'P0001',
  'messages: only the sender can edit or delete their own active message',
  'The receiver cannot edit the sender message'
);

SELECT is(
  (SELECT content FROM public.messages WHERE id = 'f5100000-0000-4000-8000-000000000002'),
  'Expired body',
  'Rejected updates leave the original message unchanged'
);

SELECT * FROM finish();
ROLLBACK;

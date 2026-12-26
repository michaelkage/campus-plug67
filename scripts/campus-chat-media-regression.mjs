import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const [directChat, groupChat, inbox, nav, directMigration, groupMigration, reactionMigration] = await Promise.all([
  readFile(new URL('../src/components/chat/MarketplaceChat.tsx', import.meta.url), 'utf8'),
  readFile(new URL('../src/pages/CampusHub.tsx', import.meta.url), 'utf8'),
  readFile(new URL('../src/pages/Chat.jsx', import.meta.url), 'utf8'),
  readFile(new URL('../src/components/layout/TopNav.jsx', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/migrations/20261226131346_direct_chat_media_attachments.sql', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/migrations/20261226130813_automatic_academic_groups_and_chat_reads.sql', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/migrations/20261226134906_group_chat_reactions.sql', import.meta.url), 'utf8'),
])
assert.ok(directChat.includes("from('campus-direct-chat-media')"), 'Direct chat media must use its private bucket')
assert.ok(directChat.includes("message_type: isImage ? 'image' : 'video'"), 'Direct chat must persist media message types')
assert.ok(directChat.includes('media_size_bytes: file.size'), 'Direct chat must persist attachment size')
assert.ok(directChat.includes('file.size > limit'), 'Direct chat must enforce 8 MB images / 16 MB videos')
assert.ok(directChat.includes('createSignedUrl(message.media_path'), 'Direct chat attachments must use signed URLs')
assert.ok(groupChat.includes("from('campus-chat-media')"), 'Group chat media must use its private bucket')
assert.ok(groupChat.includes("rpc('mark_group_chat_read'"), 'Opening a group must mark messages read')
assert.ok(groupChat.includes("rpc('get_my_group_unread_counts'"), 'Group unread counts must be server-side')
assert.ok(groupChat.includes('Seen'), 'Group messages must expose read receipts')
assert.ok(groupChat.includes('toggleReaction') && groupChat.includes('group-message-reactions'), 'Group messages must support emoji reactions')
assert.ok(groupChat.includes('reply_to_id') && groupChat.includes('Replying to'), 'Group messages must support reply previews')
assert.ok(groupChat.includes('typingNames') && groupChat.includes(".on('presence'"), 'Group chat must expose ephemeral typing presence')
assert.ok(reactionMigration.includes('Members read group message reactions') && reactionMigration.includes('Members add own group message reactions'), 'Reactions must be membership-scoped')
assert.ok(groupChat.includes('file.size>limit'), 'Group media must enforce upload limits')
assert.ok(inbox.includes('chat-academic-groups'), 'Messages inbox must include academic groups')
assert.ok(inbox.includes('/campus-hub?group='), 'Academic group shortcuts must open the selected room')
assert.ok(nav.includes('unreadMessagesTotal'), 'Chat navigation badge must include group unread messages')
assert.ok(directMigration.includes('campus-direct-chat-media') && directMigration.includes('storage.foldername(name)'), 'Direct media storage must be private and participant-scoped')
assert.ok(directMigration.includes('media_size_bytes BETWEEN 0 AND 16777216'), 'Direct attachments must have a hard database size cap')
assert.ok(groupMigration.includes('Members see only joined groups'), 'Group directory must be membership-only')
assert.ok(groupMigration.includes('profiles_sync_academic_groups_update'), 'Programme changes must resync academic group memberships')
console.log('Campus chat media, academic membership, unread count and read receipt regression checks passed.')

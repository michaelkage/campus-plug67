import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const [hub, migration, mapping, actions, mediaTypes] = await Promise.all([
  readFile(new URL('../src/pages/CampusHub.tsx', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/migrations/20261226130813_automatic_academic_groups_and_chat_reads.sql', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/migrations/20261226130942_include_legacy_course_faculty_mapping.sql', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/migrations/20261226160000_group_chat_message_actions.sql', import.meta.url), 'utf8'),
  readFile(new URL('../supabase/migrations/20261226161000_group_chat_media_message_types.sql', import.meta.url), 'utf8'),
])
assert.ok(hub.includes("from('group_chat_members').select('group_id')"), 'Group list must start from the current user memberships')
assert.ok(hub.includes(".in('group_scope',['department','faculty'])"), 'Only automatic academic groups are displayed')
assert.ok(!hub.includes("from('group_chats').select('*').eq('university'"), 'Do not list every department group at a university')
assert.ok(hub.includes("rpc('mark_group_chat_read'"), 'Opening a group must persist read receipts')
assert.ok(hub.includes("rpc('get_my_group_unread_counts'"), 'Group unread badges must use server-side counts')
assert.ok(hub.includes("campus-chat-media"), 'Group media must use the private chat bucket')
assert.ok(hub.includes('file.size>limit'), 'Group media must enforce small upload limits')
assert.ok(hub.includes("message_type:isImage?'image':'video'"), 'Images and videos must be sent as typed media')
assert.ok(hub.includes('Seen'), 'Outgoing messages must show group read receipts')
assert.ok(migration.includes('profiles_sync_academic_groups_insert') && migration.includes('profiles_sync_academic_groups_update'), 'New profiles and academic changes must sync group memberships')
assert.ok(migration.includes('Members see only joined groups'), 'Group chat visibility must be membership-only')
assert.ok(migration.includes('Members read joined group messages') && migration.includes('Members send to joined groups'), 'Group messages must require membership')
assert.ok(migration.includes('group_chat_message_reads'), 'Group read receipt storage must exist')
assert.ok(migration.includes('campus-chat-media') && migration.includes('storage.foldername(name)'), 'Chat media must be private and membership-scoped')
assert.ok(mapping.includes('ORDER BY d.is_active DESC'), 'Legacy course faculty mapping must remain available')
assert.ok(actions.includes('Authors update recent group messages') && actions.includes('FOR UPDATE TO authenticated'), 'Only authors may update recent group messages')
assert.ok(actions.includes('guard_group_chat_message_update') && actions.includes("interval '60 seconds'"), 'The database must enforce the 60-second edit/delete window')
assert.ok(actions.includes('deleted_at') && actions.includes("'[Message deleted]'"), 'Group deletion must be a protected soft delete')
assert.ok(actions.includes('GRANT UPDATE (body, deleted_at)'), 'Authenticated users must only receive the two editable columns')
assert.ok(hub.includes('const handleEdit=async') && hub.includes('const handleDelete=async') && hub.includes('const handleForward=async'), 'Academic group messages must expose edit, delete and forward handlers')
assert.ok(hub.includes("scanChatMessage('temp-group-edit-") && hub.includes("scanChatMessage('temp-group-forward-"), 'Edited and forwarded group text must pass Trust Guard')
assert.ok(hub.includes("storage.from('campus-chat-media').download(sourcePath)") && hub.includes("storage.from('campus-chat-media').upload(copiedPath"), 'Forwarded group media must be copied into member-scoped storage')
assert.ok(hub.includes("writeSecurityAudit('group_chat_message'"), 'Group message actions must write audit events')
assert.ok(mediaTypes.includes("'image','video'"), 'Academic group media types must be allowed by the database constraint')
console.log('Automatic academic group, member-only visibility, read receipt and private media regression checks passed.')

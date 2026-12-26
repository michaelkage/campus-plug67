import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const [chat, debuggerWidget, notifications, notificationNavigation] = await Promise.all([
  readFile(new URL('../src/components/chat/MarketplaceChat.tsx', import.meta.url), 'utf8'),
  readFile(new URL('../src/components/RuntimeDebugger.tsx', import.meta.url), 'utf8'),
  readFile(new URL('../src/pages/Notifications.jsx', import.meta.url), 'utf8'),
  readFile(new URL('../src/lib/notificationNavigation.js', import.meta.url), 'utf8'),
])

assert.ok(chat.includes('const EDIT_WINDOW_MS = 60_000'), 'Messages must retain the 60-second edit/delete window')
assert.ok(chat.includes(".update({ content: newContent })") && chat.includes(".eq('sender_id', currentUserId)"), 'Message edits must be restricted to the sender')
assert.ok(chat.includes("content: '[Message deleted]'") && chat.includes(".eq('sender_id', currentUserId)"), 'Message deletion must be a sender-owned soft delete')
assert.ok(chat.includes("onForward={setForwardMessage}"), 'Every non-deleted chat message must expose forwarding')
assert.ok(chat.includes("supabase.rpc('get_chat_inbox')"), 'Forward targets must come from the signed-in user conversation inbox')
assert.ok(chat.includes("scanChatMessage(`temp-forward-"), 'Forwarded text must pass through Trust Guard using the raw-content preflight path')
assert.ok(chat.includes("scanChatMessage(`temp-edit-"), 'Edited text must pass through Trust Guard using the raw-content preflight path')
assert.ok(chat.includes("storage.from('campus-direct-chat-media').download"), 'Forwarding media must read through the private storage policy')
assert.ok(chat.includes("`${currentUserId}/${target.id}/"), 'Forwarded media must be copied into recipient-scoped storage')
assert.ok(chat.includes("writeSecurityAudit('message', forwardMessage.id, 'forward'"), 'Forward actions must be audited')
assert.ok(chat.includes('!isDeleted&&message.mediaUrl'), 'Soft-deleted messages must not keep rendering attachments')

assert.ok(debuggerWidget.includes('const [enabled, setEnabled] = useState(false)'), 'Debugger launcher must be disabled by default')
assert.ok(debuggerWidget.includes("event.key.toLowerCase() === 'd'"), 'Debugger must have a hidden keyboard activation')
assert.ok(debuggerWidget.includes('onPointerDown'), 'Debugger launcher must support pointer dragging')
assert.ok(debuggerWidget.includes("localStorage.setItem('cp-debugger-position'"), 'Debugger position must persist locally')
assert.ok(debuggerWidget.includes('if (!enabled) return null'), 'No debugger launcher may render while disabled')

assert.ok(notifications.includes('refetchInterval: 30_000'), 'Notification inbox must recover from missed realtime events')
assert.ok(notifications.includes('refetchOnWindowFocus: true'), 'Notification inbox must refresh when the user returns to the tab')
assert.ok(notificationNavigation.includes('/workspace?other='), 'New-message notifications must open the matching direct conversation')

console.log('Chat edit/delete/forward, private media forwarding, debugger visibility/drag and notification regressions passed.')

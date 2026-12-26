import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const [migration, settings, notifications, timetable, notificationNavigation] = await Promise.all([
  readFile(new URL('../supabase/migrations/20261226100000_academic_class_reminders.sql', import.meta.url), 'utf8'),
  readFile(new URL('../src/pages/Settings.jsx', import.meta.url), 'utf8'),
  readFile(new URL('../src/pages/Notifications.jsx', import.meta.url), 'utf8'),
  readFile(new URL('../src/pages/Home.jsx', import.meta.url), 'utf8'),
  readFile(new URL('../src/lib/notificationNavigation.js', import.meta.url), 'utf8'),
])

for (const value of [
  'academic_class_reminder_deliveries',
  'unique (session_id, user_id, reminder_type)',
  'enable row level security',
  'revoke all on table public.academic_class_reminder_deliveries from public, anon, authenticated, service_role',
  "s.starts_at > now() + interval '25 minutes'",
  "s.starts_at <= now() + interval '30 minutes'",
  "s.starts_at > now() + interval '55 minutes'",
  "s.starts_at <= now() + interval '60 minutes'",
  "s.attendance_required = true",
  "coalesce(p.preferences ->> 'classAlerts', 'true') <> 'false'",
  "'class_alert'",
  "'/timetable'",
  'on conflict (session_id, user_id, reminder_type) do nothing',
  'request.jwt.claim.role',
  'service_role',
  'cron.schedule',
  "'campus-academic-class-reminders'",
  "'*/5 * * * *'",
]) assert.ok(migration.toLowerCase().includes(value.toLowerCase()), `Academic reminder worker missing invariant: ${value}`)

assert.ok(settings.includes('classAlerts:true'), 'Academic reminders must be enabled by default')
assert.ok(settings.includes("update('classAlerts',e.target.checked)"), 'Students must be able to opt out of academic reminders')
assert.ok(settings.includes('checked={prefs.classAlerts !== false}'), 'Reminder preference must handle profiles created before this setting')
assert.ok(settings.includes('Academic reminders'), 'Settings must explain academic reminders')
assert.ok(notifications.includes("class_alert:           '🎓'"), 'Class alerts must have a dedicated notification icon')
assert.ok(notificationNavigation.includes("const internalPath = data.path || data.url || data.route"), 'Notification destinations must prioritize safe internal paths')
assert.ok(notificationNavigation.includes("case 'class_alert':") && notificationNavigation.includes("return '/timetable'"), 'Class reminders must open their safe internal timetable path')
assert.ok(timetable.includes('Coming up this week'), 'The reminder destination must have the weekly class command centre')

console.log('Academic class reminder idempotency, schedule, preferences and inbox regression checks passed.')

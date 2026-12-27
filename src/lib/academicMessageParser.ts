export type AcademicMessageFields = {
  course_code?: string
  title?: string
  lecturer?: string
  venue?: string
  starts_at?: string
  ends_at?: string
  attendance_required?: boolean
  attendance_notes?: string
  attendance_url?: string
  class_url?: string
  drive_url?: string
  materials_url?: string
  status?: 'scheduled' | 'cancelled'
}

export type AcademicMessageParse = {
  fields: AcademicMessageFields
  warnings: string[]
}

const monthNumbers: Record<string, number> = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3,
  apr: 4, april: 4, may: 5, jun: 6, june: 6, jul: 7, july: 7,
  aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10,
  october: 10, nov: 11, november: 11, dec: 12, december: 12,
}

function localDateTime(year: number, month: number, day: number, hour: number, minute: number) {
  const date = new Date(year, month - 1, day, hour, minute)
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${year}-${pad(month)}-${pad(day)}T${pad(hour)}:${pad(minute)}`
}

function parseTime(value: string) {
  const match = value.trim().match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/i)
  if (!match) return null
  let hour = Number(match[1])
  const minute = Number(match[2] || 0)
  const suffix = match[3]?.toLowerCase()
  if (minute > 59 || hour > 23 || (suffix && (hour < 1 || hour > 12))) return null
  if (suffix === 'pm' && hour !== 12) hour += 12
  if (suffix === 'am' && hour === 12) hour = 0
  return { hour, minute }
}

function extractDate(text: string) {
  const numeric = text.match(/\b(\d{1,2})[/-](\d{1,2})[/-](20\d{2})\b/)
  if (numeric) return { day: Number(numeric[1]), month: Number(numeric[2]), year: Number(numeric[3]) }
  const named = text.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s*,?\s+(20\d{2})\b/i)
    || text.match(/\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\s+(\d{1,2})(?:st|nd|rd|th)?,?\s+(20\d{2})\b/i)
  if (!named) return null
  const monthFirst = /^[a-z]/i.test(named[1])
  const day = Number(monthFirst ? named[2] : named[1])
  const month = monthNumbers[(monthFirst ? named[1] : named[2]).toLowerCase()]
  return { day, month, year: Number(named[3]) }
}

function labelledValue(text: string, labels: string[]) {
  for (const line of text.split(/\r?\n/)) {
    const match = line.match(new RegExp('^\\s*(?:' + labels.join('|') + ')\\s*[:=-]\\s*(.+)$', 'i'))
    if (match?.[1]) return match[1].trim().replace(/\s+$/, '')
  }
  return ''
}

export function parseAcademicGroupMessage(source: string): AcademicMessageParse {
  const text = source.trim()
  const fields: AcademicMessageFields = {}
  const warnings: string[] = []
  if (!text) return { fields, warnings: ['Paste a class group announcement first.'] }

  const course = text.match(/\b([A-Z]{2,5})\s*[- ]?\s*(\d{2,4}[A-Z]?)\b/i)
  if (course) fields.course_code = `${course[1].toUpperCase()} ${course[2].toUpperCase()}`
  const title = labelledValue(text, ['course title', 'class title', 'course name', 'title'])
  if (title) fields.title = title
  else if (course) {
    const courseLine = text.split(/\r?\n/).find(line => line.toUpperCase().includes(course[0].toUpperCase())) || ''
    const afterCode = courseLine.replace(course[0], '').replace(/^\s*[-:|–—]\s*/, '').trim()
    if (afterCode && !/^\d{1,2}[/-]\d{1,2}/.test(afterCode)) fields.title = afterCode.slice(0, 140)
  }

  fields.lecturer = labelledValue(text, ['lecturer', 'facilitator', 'instructor']) || undefined
  fields.venue = labelledValue(text, ['venue', 'location', 'classroom', 'hall']) || undefined

  const date = extractDate(text)
  const timeRange = text.match(/\b(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)\s*(?:-|–|—|to|until)\s*(\d{1,2}(?::\d{2})?\s*(?:am|pm)?)\b/i)
  const singleTime = text.match(/\b(?:by|at|time\s*[:=]?)\s*(\d{1,2}(?::\d{2})?\s*(?:am|pm))\b/i)
  if (date && (timeRange || singleTime)) {
    const startTime = parseTime(timeRange?.[1] || singleTime?.[1] || '')
    let endTime = timeRange ? parseTime(timeRange[2]) : null
    if (startTime && endTime) {
      if (timeRange && !/am|pm/i.test(timeRange[1]) && /pm/i.test(timeRange[2]) && endTime.hour - startTime.hour > 6) startTime.hour += 12
      if (endTime.hour < startTime.hour && !/am|pm/i.test(timeRange?.[2] || '')) endTime.hour += 12
      fields.starts_at = localDateTime(date.year, date.month, date.day, startTime.hour, startTime.minute) || undefined
      fields.ends_at = localDateTime(date.year, date.month, date.day, endTime.hour, endTime.minute) || undefined
    } else if (startTime) {
      fields.starts_at = localDateTime(date.year, date.month, date.day, startTime.hour, startTime.minute) || undefined
    }
  } else {
    warnings.push('Date and time were not both clear. Enter them manually; the parser will not guess.')
  }

  const urls = [...text.matchAll(/https?:\/\/[^\s<>()]+/gi)].map(match => match[0].replace(/[),.;]+$/, ''))
  for (const url of urls) {
    const lower = url.toLowerCase()
    const line = text.split(/\r?\n/).find(candidate => candidate.includes(url))?.toLowerCase() || ''
    const labelledAttendance = /attendance|registration|sign[- ]?in|check[- ]?in|form/.test(line)
    const labelledDrive = /drive|folder|google docs|class materials/.test(line)
    const labelledClass = /online class|meeting|join link|zoom|meet|teams/.test(line)
    const labelledMaterials = /materials|slides|notes|resources|handout/.test(line)
    if (labelledAttendance && !fields.attendance_url) fields.attendance_url = url
    else if (labelledDrive && !fields.drive_url) fields.drive_url = url
    else if (labelledClass && !fields.class_url) fields.class_url = url
    else if (labelledMaterials && !fields.materials_url) fields.materials_url = url
    else if (!fields.attendance_url && (lower.includes('forms.gle') || lower.includes('forms.google.com'))) fields.attendance_url = url
    else if (!fields.drive_url && (lower.includes('drive.google.com') || lower.includes('docs.google.com'))) fields.drive_url = url
    else if (!fields.class_url && /(meet\.google|zoom\.us|teams\.microsoft)/.test(lower)) fields.class_url = url
    else if (!fields.materials_url) fields.materials_url = url
  }

  const attendanceLines = text.split(/\r?\n/).filter(line => /attendance|compulsory presence|sign[- ]?in|attendance sheet/i.test(line))
  if (attendanceLines.length) {
    fields.attendance_required = !/not required|optional|no attendance/i.test(attendanceLines.join(' '))
    fields.attendance_notes = attendanceLines.join(' ').trim().slice(0, 1000)
  }
  if (/\b(cancelled|canceled|class is off|lecture is off)\b/i.test(text)) fields.status = 'cancelled'

  if (!fields.course_code) warnings.push('Course code was not detected.')
  if (!fields.title) warnings.push('Course title was not detected; add it before publishing.')
  if (!fields.venue) warnings.push('Venue was not detected.')
  if (!fields.lecturer) warnings.push('Lecturer was not detected.')
  if (!fields.starts_at) warnings.push('Class date/time was not confidently detected.')
  if (!urls.length) warnings.push('No links were found. Add attendance, class, Drive or materials links if the message contains them.')
  return { fields, warnings }
}


export type AcademicMessageBatchParse = {
  sessions: AcademicMessageParse[]
  warnings: string[]
  ignoredMessages: number
}

/** WhatsApp export headers are message timestamps, never class dates. */
function splitForwardedMessages(source: string) {
  const header = /^\\[(\\d{1,2}\\/\\d{1,2}),\\s*(\\d{1,2}:\\d{2}\\s*(?:am|pm))\\]\\s*([^:]+):\\s*(.*)$/i
  const messages: Array<{ body: string; sentAt?: string }> = []
  let current: { body: string; sentAt?: string } | null = null
  for (const line of source.split(/\\r?\\n/)) {
    const match = line.match(header)
    if (match) {
      if (current) messages.push(current)
      current = { body: match[4], sentAt: match[1] }
    } else if (current) {
      current.body += \`\\n\${line}\`
    } else if (line.trim()) {
      current = { body: line, sentAt: undefined }
    }
  }
  if (current) messages.push(current)
  return messages
}

const coursePattern = /\\b([A-Z]{2,5}(?:-[A-Z]{2,5})?)\\s*[- ]?\\s*(\\d{2,4}[A-Z]?)\\b/i
const courseCodeFrom = (text: string) => {
  const match = text.match(coursePattern)
  return match ? \`\${match[1].toUpperCase()} \${match[2].toUpperCase()}\` : ''
}
const hasClassIntent = (text: string) =>
  /\\b(class|lecture|timetable|online class|zoom meeting|scheduled zoom|attendance|possible class|time (?:has been )?(?:shifted|changed)|will be held|class is still)\\b/i.test(text)

function extractClockTimes(text: string) {
  const values: string[] = []
  const range = /\\b(\\d{1,2}(?::\\d{2})?\\s*(?:am|pm))\\s*(?:-|–|—|to|until)\\s*(\\d{1,2}(?::\\d{2})?\\s*(?:am|pm))\\b/gi
  for (const match of text.matchAll(range)) values.push(\`\${match[1].replace(/\\s+/g, '').toLowerCase()}–\${match[2].replace(/\\s+/g, '').toLowerCase()}\`)
  const zoom = text.match(/\\bTime:\\s*(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:t(?:ember)?)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\\s+\\d{1,2},?\\s+20\\d{2}\\s+(\\d{1,2}(?::\\d{2})?\\s*(?:am|pm))\\b/i)
  if (zoom) values.push(\`\${zoom[1].replace(/\\s+/g, '').toLowerCase()} (Zoom invite)\`)
  return [...new Set(values)]
}

function parseWeeklyRows(source: string) {
  const rows: Array<{ day: string; body: string; code: string; title: string; venue: string; time: string }> = []
  const dayPattern = /\\b(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\\b/gi
  const dayMatches = [...source.matchAll(dayPattern)]
  const timePattern = /(\\d{1,2}:\\d{2}\\s*[ap]m\\s*(?:-|–|—|to)\\s*\\d{1,2}:\\d{2}\\s*[ap]m)\\s*:\\s*/gi
  for (let dayIndex = 0; dayIndex < dayMatches.length; dayIndex++) {
    const dayMatch = dayMatches[dayIndex]
    const sectionStart = (dayMatch.index || 0) + dayMatch[0].length
    const sectionEnd = dayMatches[dayIndex + 1]?.index ?? source.length
    const section = source.slice(sectionStart, sectionEnd)
    const times = [...section.matchAll(timePattern)]
    for (let index = 0; index < times.length; index++) {
      const match = times[index]
      const bodyStart = (match.index || 0) + match[0].length
      const bodyEnd = times[index + 1]?.index ?? section.length
      const body = section.slice(bodyStart, bodyEnd).trim()
      const code = courseCodeFrom(body)
      if (!code) continue
      const title = body.replace(coursePattern, '').replace(/^\\s*[-:|–—]\\s*/, '').split(/\\s*\\(/)[0].trim()
      const venue = body.match(/\\(([^)]+)\\)/)?.[1] || ''
      rows.push({ day: dayMatch[1], body, code, title, venue, time: match[1].trim() })
    }
  }
  return rows
}

/**
 * Understands WhatsApp exports, separate Zoom invitations, and weekly
 * calendar summaries. Message timestamps are not class dates. Recurring
 * weekday rows remain undated drafts because the database stores occurrences.
 */
export function parseAcademicGroupMessageBatch(source: string): AcademicMessageBatchParse {
  const weeklyRows = parseWeeklyRows(source)
  if (weeklyRows.length) {
    return {
      sessions: weeklyRows.map(row => ({
        fields: { course_code: row.code, title: row.title || undefined, venue: row.venue || undefined },
        warnings: [\`Recurring weekly block: \${row.day}, \${row.time}. Choose a specific date before publishing this occurrence.\`],
      })),
      warnings: ['This looks like a baseline weekly timetable, not a dated class announcement. Recurring schedules are kept as review drafts; no dates have been invented.'],
      ignoredMessages: 0,
    }
  }

  const messages = splitForwardedMessages(source)
  // Keep the original heading-based path for compact multi-class announcements.
  const heading = /^\\s*(?:[-*•]\\s*)?([A-Z]{2,5})\\s*[- ]?\\s*(\\d{2,4}[A-Z]?)\\s*(?:[-:|–—]\\s*.*)?\\s*$/i
  const lines = source.split(/\\r?\\n/)
  const starts = lines.flatMap((line, index) => heading.test(line) ? [index] : [])
  if (starts.length > 1 && messages.length <= 1) {
    const preamble = lines.slice(0, starts[0]).filter(line =>
      /^\\s*(?:date|day|time|schedule)\\s*[:=-]/i.test(line) && !/https?:\\/\\//i.test(line),
    )
    const sessions = starts.map((start, index) => {
      const end = starts[index + 1] ?? lines.length
      return parseAcademicGroupMessage([...preamble, ...lines.slice(start, end)].join('\\n'))
    })
    const warnings: string[] = []
    if (preamble.length) warnings.push('Date/time details before the first course heading were applied to every class. Confirm that they really are shared.')
    if (lines.slice(0, starts[0]).some(line => /https?:\\/\\//i.test(line))) warnings.push('Links before the first course heading were not assigned. Move each link into its class section.')
    return { sessions, warnings, ignoredMessages: 0 }
  }

  const grouped = new Map<string, string[]>()
  let currentCode = ''
  let ignoredMessages = 0
  for (const message of messages) {
    const body = message.body.trim()
    const foundCode = courseCodeFrom(body)
    if (foundCode && hasClassIntent(body)) {
      currentCode = foundCode
      grouped.set(currentCode, [...(grouped.get(currentCode) || []), body])
    } else if (foundCode && /(topic:|join zoom meeting|meeting id:)/i.test(body)) {
      currentCode = foundCode
      grouped.set(currentCode, [...(grouped.get(currentCode) || []), body])
    } else if (currentCode && /attendance|don't go offline|do not go offline|presence will be taken|zoom link|connection issues|class is still|join zoom meeting|zoom\\.us\\/j\\//i.test(body)) {
      grouped.set(currentCode, [...(grouped.get(currentCode) || []), body])
    } else {
      ignoredMessages++
    }
  }

  if (!grouped.size) {
    const single = parseAcademicGroupMessage(source)
    const warnings = [...single.warnings]
    if (ignoredMessages) warnings.unshift(\`\${ignoredMessages} message(s) looked like reminders or general chat and were not turned into class entries.\`)
    return { sessions: [single], warnings, ignoredMessages }
  }

  const sessions: AcademicMessageParse[] = []
  const batchWarnings: string[] = []
  for (const [code, parts] of grouped) {
    const combined = parts.join('\\n')
    const parsedParts = parts.map(part => parseAcademicGroupMessage(part))
    const fields: AcademicMessageFields = { course_code: code }
    for (const parsed of parsedParts) {
      const f = parsed.fields
      if (f.title && !fields.title && !f.title.toLowerCase().includes('online class')) fields.title = f.title
      if (f.lecturer) fields.lecturer = f.lecturer
      if (f.venue) fields.venue = f.venue
      if (f.attendance_required !== undefined) fields.attendance_required = f.attendance_required
      if (f.attendance_notes) fields.attendance_notes = [fields.attendance_notes, f.attendance_notes].filter(Boolean).join(' ').slice(0, 1000)
      if (f.status) fields.status = f.status
    }

    const urls = [...new Set([...combined.matchAll(/https?:\/\/[^\s<>()]+/gi)].map(match => match[0].replace(/[),.;]+$/, '')))]
    const lines = combined.split(/\r?\n/)
    const labelled = (pattern: RegExp) => urls.filter(url => lines.some(line => line.includes(url) && pattern.test(line)))
    const chooseLink = (candidates: string[], label: string) => {
      if (candidates.length === 1) return candidates[0]
      if (candidates.length > 1) batchWarnings.push(code + ': multiple ' + label + ' links were found. Choose the correct one manually.')
      return undefined
    }
    const joinLinks = urls.filter(url => /zoom\.us\/j\/|meet\.google\.com|teams\.microsoft\.com/i.test(url))
    fields.class_url = chooseLink(joinLinks, 'class join')
    const attendanceCandidates = labelled(/attendance|registration|sign[- ]?in|check[- ]?in|form/i)
    const attendanceLinks = attendanceCandidates.length ? attendanceCandidates : urls.filter(url => /forms\.gle|forms\.google\.com/i.test(url))
    fields.attendance_url = chooseLink(attendanceLinks, 'attendance')
    const driveCandidates = labelled(/drive|folder|google docs|class materials/i)
    const driveLinks = driveCandidates.length ? driveCandidates : urls.filter(url => /drive\.google\.com|docs\.google\.com/i.test(url))
    fields.drive_url = chooseLink(driveLinks.filter(url => url !== fields.attendance_url), 'Drive')
    const materialsCandidates = labelled(/materials|slides|notes|resources|handout/i)
    fields.materials_url = chooseLink(materialsCandidates.filter(url => url !== fields.attendance_url && url !== fields.drive_url), 'materials')

    const ranges = [...new Set(parts.flatMap(extractClockTimes))]
    const datedParts = parsedParts.filter(part => part.fields.starts_at)
    const uniqueStarts = [...new Set(datedParts.map(part => part.fields.starts_at))]
    if (ranges.length > 1) {
      batchWarnings.push(\`\${code}: conflicting class times detected (\${ranges.join(' vs ')}). The date/time was left blank for review.\`)
    } else if (uniqueStarts.length === 1 && ranges.length <= 1) {
      const sourceWithDate = parsedParts.find(part => part.fields.starts_at)?.fields
      fields.starts_at = sourceWithDate?.starts_at
      fields.ends_at = sourceWithDate?.ends_at
    } else if (ranges.length === 1) {
      batchWarnings.push(\`\${code}: time \${ranges[0]} was detected, but no reliable class date was found. Choose the date before publishing.\`)
    } else {
      batchWarnings.push(\`\${code}: no reliable class date and time were found. Review before publishing.\`)
    }

    if (/attendance|don't go offline|do not go offline|presence will be taken/i.test(combined)) {
      fields.attendance_required = true
      fields.attendance_notes = [fields.attendance_notes, 'Attendance will be taken; stay available for the class.'].filter(Boolean).join(' ').slice(0, 1000)
    }
    const missing: string[] = []
    if (!fields.title) missing.push('Course title needs confirmation.')
    if (!fields.class_url && /zoom|online class/i.test(combined)) missing.push('No usable join link was found; calendar/ICS links are not treated as join links.')
    sessions.push({ fields, warnings: missing })
  }

  if (ignoredMessages) batchWarnings.push(\`\${ignoredMessages} unrelated, reminder or general-chat message(s) were ignored rather than published.\`)
  return { sessions, warnings: batchWarnings, ignoredMessages }
}


export type ExistingAcademicSession = { id: string; course_code: string; starts_at: string; ends_at?: string | null; status?: string }

/** Suggest a change only for one unambiguous same-course, same-day session with a materially different start time. Never writes. */
export function findPossibleClassUpdate(incoming: Pick<AcademicMessageFields, 'course_code' | 'starts_at'>, existing: ExistingAcademicSession[]): ExistingAcademicSession | null {
  if (!incoming.course_code || !incoming.starts_at) return null
  const normalize = (value: string) => value.replace(/[^a-z0-9]/gi, '').toUpperCase()
  const courseMatches = (left: string, right: string) => {
    const variants = (value: string) => { const compact = normalize(value); const suffix = value.includes('-') ? normalize(value.slice(value.indexOf('-') + 1)) : compact; return new Set([compact, suffix]) }
    const a = variants(left); const b = variants(right)
    return [...a].some(value => b.has(value))
  }
  const dayKey = (value: string) => { const date = new Date(value); return Number.isNaN(date.getTime()) ? '' : [date.getFullYear(), date.getMonth(), date.getDate()].join('-') }
  const incomingTime = new Date(incoming.starts_at).getTime()
  const matches = existing.filter(item => item.id && item.status !== 'cancelled' && courseMatches(item.course_code, incoming.course_code || '') && dayKey(item.starts_at) === dayKey(incoming.starts_at || '') && Math.abs(new Date(item.starts_at).getTime() - incomingTime) >= 15 * 60_000)
  return matches.length === 1 ? matches[0] : null
}

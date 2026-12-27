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
}

/** Split a forwarded message into course sections with links scoped to each section. */
export function parseAcademicGroupMessageBatch(source: string): AcademicMessageBatchParse {
  const lines = source.split(/\r?\n/)
  const heading = /^\s*(?:[-*•]\s*)?([A-Z]{2,5})\s*[- ]?\s*(\d{2,4}[A-Z]?)\s*(?:[-:|–—]\s*.*)?\s*$/i
  const starts = lines.flatMap((line, index) => heading.test(line) ? [index] : [])
  if (starts.length <= 1) return { sessions: [parseAcademicGroupMessage(source)], warnings: [] }

  const preamble = lines.slice(0, starts[0]).filter(line =>
    /^\s*(?:date|day|time|schedule)\s*[:=-]/i.test(line) && !/https?:\/\//i.test(line),
  )
  const sessions = starts.map((start, index) => {
    const end = starts[index + 1] ?? lines.length
    return parseAcademicGroupMessage([...preamble, ...lines.slice(start, end)].join('\n'))
  })
  const warnings: string[] = []
  if (preamble.length) warnings.push('Date/time details before the first course heading were applied to every class. Confirm that they really are shared.')
  if (lines.slice(0, starts[0]).some(line => /https?:\/\//i.test(line))) warnings.push('Links before the first course heading were not assigned. Move each link into its class section.')
  return { sessions, warnings }
}

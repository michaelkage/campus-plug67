import { describe, expect, it } from 'vitest'
import { parseAcademicGroupMessage, parseAcademicGroupMessageBatch } from './academicMessageParser'

describe('parseAcademicGroupMessage', () => {
  it('extracts a structured class announcement and its links', () => {
    const result = parseAcademicGroupMessage([
      'CSC 301 - Data Structures',
      'Date: 12 January 2027',
      'Time: 10:00am - 12:00pm',
      'Venue: LT1, Faculty of Science',
      'Lecturer: Dr Ada',
      'Attendance is compulsory. Bring your student ID.',
      'Drive: https://drive.google.com/drive/folders/example',
      'Attendance form: https://forms.google.com/example',
    ].join('\n'))
    expect(result.fields.course_code).toBe('CSC 301')
    expect(result.fields.title).toBe('Data Structures')
    expect(result.fields.venue).toBe('LT1, Faculty of Science')
    expect(result.fields.lecturer).toBe('Dr Ada')
    expect(result.fields.starts_at).toBe('2027-01-12T10:00')
    expect(result.fields.ends_at).toBe('2027-01-12T12:00')
    expect(result.fields.attendance_required).toBe(true)
    expect(result.fields.drive_url).toContain('drive.google.com')
    expect(result.fields.attendance_url).toContain('forms.google.com')
  })

  it('accepts common Nigerian day-first dates with ordinal suffixes and a comma', () => {
    const result = parseAcademicGroupMessage([
      'CSC 302 - Algorithms',
      'Date: 12th January, 2027',
      'Time: 10am - 12pm',
      'Venue: LT3',
    ].join('\n'))
    expect(result.fields.starts_at).toBe('2027-01-12T10:00')
    expect(result.fields.ends_at).toBe('2027-01-12T12:00')
  })

  it('splits a forwarded multi-course message and keeps each class links scoped', () => {
    const result = parseAcademicGroupMessageBatch([
      'CSC 301 - Data Structures',
      'Date: 12 January 2027',
      'Time: 10am - 12pm',
      'Attendance: https://forms.google.com/csc301',
      'Drive: https://drive.google.com/drive/folders/csc301',
      '',
      'MTH 302 - Linear Algebra',
      'Date: 13 January 2027',
      'Time: 1pm - 3pm',
      'Attendance: https://forms.google.com/mth302',
      'Drive: https://drive.google.com/drive/folders/mth302',
    ].join('\n'))
    expect(result.sessions).toHaveLength(2)
    expect(result.sessions[0].fields.course_code).toBe('CSC 301')
    expect(result.sessions[0].fields.attendance_url).toContain('csc301')
    expect(result.sessions[0].fields.drive_url).toContain('csc301')
    expect(result.sessions[1].fields.course_code).toBe('MTH 302')
    expect(result.sessions[1].fields.attendance_url).toContain('mth302')
    expect(result.sessions[1].fields.drive_url).toContain('mth302')
  })


  it('groups WhatsApp messages and Zoom invitations by course without using chat timestamps as class dates', () => {
    const source = [
      '[27/11, 10:51 am] +234 706 283 8454: Less than 10 mins to go @all',
      '[27/11, 12:09 pm] +234 706 283 8454: Please no one should drop their names or reg number on the call, the time for that will be announced.',
      '[02/12, 3:10 pm] +234 706 283 8454: Good afternoon! The FES-111 online class has been shifted to 4pm-6pm. The zoom link will be sent soon.',
      '[02/12, 4:05 pm] +234 706 283 8454: The lecturer is experiencing connection issues. The class is still going to be held today.',
      '[02/12, 4:05 pm] +234 706 283 8454: Note: attendance will be taken in today’s class.',
      'Simeon is inviting you to a scheduled Zoom meeting.',
      'Topic: FES111',
      'Time: Nov 25, 2026 11:00 AM West Central Africa',
      'Weekly: https://us02web.zoom.us/meeting/example/ics?token=secret',
      'Join Zoom Meeting',
      'https://us02web.zoom.us/j/87975473589?pwd=example',
      'Omerah Zion Ugbedeojo is inviting you to a scheduled Zoom meeting.',
      'Join Zoom Meeting',
      'https://us05web.zoom.us/j/87493128166?pwd=example',
    ].join('\n')
    const result = parseAcademicGroupMessageBatch(source)
    expect(result.sessions).toHaveLength(1)
    expect(result.sessions[0].fields.course_code).toBe('FES 111')
    expect(result.sessions[0].fields.attendance_required).toBe(true)
    expect(result.sessions[0].fields.class_url).toBeUndefined()
    expect(result.warnings.some(warning => warning.includes('multiple class join links'))).toBe(true)
    expect(result.sessions[0].fields.starts_at).toBeUndefined()
    expect(result.warnings.some(warning => warning.includes('conflicting class times'))).toBe(true)
    expect(result.ignoredMessages).toBeGreaterThanOrEqual(2)
  })

  it('extracts weekly timetable rows as undated drafts, never invented calendar occurrences', () => {
    const result = parseAcademicGroupMessageBatch([
      'Monday 8:00 AM - 10:00 AM: AMS101 Lecture (DLI, 1st Floor, Block B, Room 3) 9:00 AM - 10:00 AM: CHM-CM101 Lecture (Virtual Class)',
      'Tuesday',
      '1:00 PM - 3:00 PM: BUD101 Lecture (Environmental Science Faculty Auditorium)',
    ].join('\n'))
    expect(result.sessions).toHaveLength(3)
    expect(result.sessions[0].fields.course_code).toBe('AMS 101')
    expect(result.sessions[0].fields.venue).toContain('DLI')
    expect(result.sessions[1].fields.course_code).toBe('CHM-CM 101')
    expect(result.sessions[0].fields.starts_at).toBeUndefined()
    expect(result.sessions[0].warnings[0]).toContain('Recurring weekly block')
    expect(result.warnings[0]).toContain('baseline weekly timetable')
  })

  it('does not invent a date or time when the message is ambiguous', () => {
    const result = parseAcademicGroupMessage('CSC 201 - Programming\nVenue: LT2\nTime will be announced')
    expect(result.fields.starts_at).toBeUndefined()
    expect(result.warnings.some(warning => warning.includes('not confidently detected'))).toBe(true)
  })

  it('recognises a cancellation without assuming a new date', () => {
    const result = parseAcademicGroupMessage('CSC 301 class is cancelled')
    expect(result.fields.status).toBe('cancelled')
    expect(result.fields.starts_at).toBeUndefined()
  })
})


describe('findPossibleClassUpdate', () => {
  it('suggests an existing same-course same-day session when its time changed', async () => {
    const { findPossibleClassUpdate } = await import('./academicMessageParser')
    const match = findPossibleClassUpdate({ course_code: 'FES 111', starts_at: '2027-01-14T17:00' }, [{ id: 'existing-1', course_code: 'LAG-FES111', starts_at: '2027-01-14T16:00:00', status: 'scheduled' }])
    expect(match?.id).toBe('existing-1')
  })
  it('does not suggest a duplicate when date and time already match', async () => {
    const { findPossibleClassUpdate } = await import('./academicMessageParser')
    expect(findPossibleClassUpdate({ course_code: 'FES 111', starts_at: '2027-01-14T16:00' }, [{ id: 'existing-1', course_code: 'FES111', starts_at: '2027-01-14T16:00:00', status: 'scheduled' }])).toBeNull()
  })
  it('does not guess between multiple same-course sessions on the same day', async () => {
    const { findPossibleClassUpdate } = await import('./academicMessageParser')
    expect(findPossibleClassUpdate({ course_code: 'FES 111', starts_at: '2027-01-14T17:00' }, [{ id: 'existing-1', course_code: 'FES 111', starts_at: '2027-01-14T14:00:00', status: 'scheduled' }, { id: 'existing-2', course_code: 'FES 111', starts_at: '2027-01-14T16:00:00', status: 'scheduled' }])).toBeNull()
  })
})

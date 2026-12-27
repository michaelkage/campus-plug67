import { describe, expect, it } from 'vitest'
import { parseAcademicGroupMessage } from './academicMessageParser'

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
    ].join('\\n'))
    expect(result.fields.starts_at).toBe('2027-01-12T10:00')
    expect(result.fields.ends_at).toBe('2027-01-12T12:00')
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

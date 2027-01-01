import { describe, expect, it } from 'vitest'
import { evaluateOpportunityEligibility, validateOpportunityEligibilityCriteria } from './opportunityEligibility'

const academic = { university: 'University of Lagos', department: 'Computer Science', course: 'Computer Science', level: '300' }
const privateProfile = {
  nationality: 'Nigerian', residence_country: 'Nigeria', date_of_birth: '2004-05-20',
  study_stage: 'undergraduate', enrollment_status: 'enrolled', cgpa: 4.2,
  cgpa_scale: 5, graduation_year: 2027, nysc_status: 'not_started',
}
const today = new Date('2026-12-31T12:00:00Z')

describe('opportunity eligibility matcher', () => {
  it('does not unlock a listing with no structured criteria', () => {
    expect(evaluateOpportunityEligibility({}, academic, privateProfile, today).status).toBe('needs_info')
  })
  it('marks a student eligible when all profile requirements match', () => {
    const result = evaluateOpportunityEligibility({ nationality_any: ['Nigerian'], study_stage_any: ['undergraduate'], min_age: 18, max_age: 25, min_cgpa: 3.5, cgpa_scale: 5 }, academic, privateProfile, today)
    expect(result.status).toBe('eligible')
  })
  it('rejects a known mismatch even when another field is missing', () => {
    const result = evaluateOpportunityEligibility({ nationality_any: ['Ghanaian'], min_age: 18 }, academic, { ...privateProfile, date_of_birth: null }, today)
    expect(result.status).toBe('not_eligible')
    expect(result.missing).toContain('date of birth')
  })
  it('requests missing data instead of treating it as a mismatch', () => {
    const result = evaluateOpportunityEligibility({ nationality_any: ['Nigerian'], min_age: 18 }, academic, { ...privateProfile, date_of_birth: null, nationality: null }, today)
    expect(result.status).toBe('needs_info')
  })
  it('normalises CGPA across different grading scales', () => {
    const result = evaluateOpportunityEligibility({ min_cgpa: 3.0, cgpa_scale: 4 }, academic, { ...privateProfile, cgpa: 4.0, cgpa_scale: 5 }, today)
    expect(result.status).toBe('eligible')
  })
  it('shows organiser document checks as warnings after a profile match', () => {
    const result = evaluateOpportunityEligibility({ study_stage_any: ['undergraduate'], manual_review: ['institutional nomination'] }, academic, privateProfile, today)
    expect(result.status).toBe('eligible')
    expect(result.reasons[1]).toContain('Before applying, confirm:')
  })
  it('allows an organiser-confirmed open-access listing without profile restrictions', () => {
    const result = evaluateOpportunityEligibility({ open_access: true, manual_review: ['Registration is subject to capacity'] }, academic, null, today)
    expect(result.status).toBe('eligible')
    expect(result.reasons[0]).toContain('no profile-based access restrictions')
  })
  it('does not allow open access to bypass profile restrictions', () => {
    expect(validateOpportunityEligibilityCriteria({ open_access: true, min_age: 18 })).toContain('cannot also have profile restrictions')
  })
  it('validates unsupported and malformed criteria', () => {
    expect(validateOpportunityEligibilityCriteria({ is_admin: true })).toContain('Unsupported')
    expect(validateOpportunityEligibilityCriteria({ min_cgpa: 3.5 })).toContain('positive grading scale')
    expect(validateOpportunityEligibilityCriteria({ manual_review: ['document check'] })).toContain('profile-matchable')
    expect(validateOpportunityEligibilityCriteria({ study_stage_any: ['undergrad'] })).toContain('unsupported value')
    expect(validateOpportunityEligibilityCriteria({ open_access: 'yes' })).toContain('may only be true')
    expect(validateOpportunityEligibilityCriteria({ open_access: false })).toContain('may only be true')
  })
})

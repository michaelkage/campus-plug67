export type EligibilityStatus = 'eligible' | 'not_eligible' | 'needs_info'

export type OpportunityEligibilityCriteria = {
  nationality_any?: string[]
  residence_country_any?: string[]
  university_any?: string[]
  faculty_any?: string[]
  department_any?: string[]
  course_any?: string[]
  level_any?: string[]
  study_stage_any?: string[]
  nysc_status_any?: string[]
  enrollment_status_any?: string[]
  min_age?: number
  max_age?: number
  min_cgpa?: number
  cgpa_scale?: number
  graduation_year_min?: number
  graduation_year_max?: number
  manual_review?: string[]
  open_access?: boolean
}

export type StudentEligibilityProfile = {
  faculty?: string | null
  nationality?: string | null
  residence_country?: string | null
  date_of_birth?: string | null
  study_stage?: string | null
  enrollment_status?: string | null
  cgpa?: number | null
  cgpa_scale?: number | null
  graduation_year?: number | null
  nysc_status?: string | null
}

export type StudentAcademicProfile = {
  university?: string | null
  department?: string | null
  course?: string | null
  level?: string | null
}

export type EligibilityResult = {
  status: EligibilityStatus
  reasons: string[]
  missing: string[]
}

const ARRAY_KEYS = [
  'nationality_any','residence_country_any','university_any','faculty_any',
  'department_any','course_any','level_any','study_stage_any',
  'nysc_status_any','enrollment_status_any','manual_review',
] as const
const NUMBER_KEYS = ['min_age','max_age','min_cgpa','cgpa_scale','graduation_year_min','graduation_year_max'] as const
const ALLOWED_KEYS = new Set<string>([...ARRAY_KEYS, ...NUMBER_KEYS, 'open_access'])
const ENUM_VALUES: Record<string, string[]> = {
  study_stage_any: ['undergraduate','masters','doctoral','recent_graduate'],
  nysc_status_any: ['not_started','in_progress','completed','exempted','not_applicable'],
  enrollment_status_any: ['enrolled','recent_graduate','not_enrolled'],
}

export function validateOpportunityEligibilityCriteria(value: unknown): string | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return 'Criteria must be a JSON object.'
  const criteria = value as Record<string, unknown>
  for (const [key, entry] of Object.entries(criteria)) {
    if (!ALLOWED_KEYS.has(key)) return `Unsupported criterion: ${key}`
    if (key === 'open_access') {
      if (entry !== true) return 'open_access may only be true when selected.'
    } else if ((ARRAY_KEYS as readonly string[]).includes(key)) {
      if (!Array.isArray(entry) || (key !== 'manual_review' && entry.length === 0) || entry.some(item => typeof item !== 'string' || !item.trim())) return `${key} must be a non-empty array of non-empty strings.`
      if (ENUM_VALUES[key] && (entry as string[]).some(item => !ENUM_VALUES[key].includes(item))) return `${key} contains an unsupported value.`
    } else if (typeof entry !== 'number' || !Number.isFinite(entry)) return `${key} must be a number.`
  }
  if (!Object.keys(criteria).some(key => key !== 'manual_review' && key !== 'open_access' && (Array.isArray(criteria[key]) ? (criteria[key] as unknown[]).length > 0 : typeof criteria[key] === 'number')) && criteria.open_access !== true) return 'Add at least one profile-matchable requirement or explicitly mark this as open access.'
  if (criteria.open_access === true && Object.keys(criteria).some(key => !['open_access','manual_review'].includes(key))) return 'Open-access listings cannot also have profile restrictions.'
  if (criteria.min_age !== undefined && (!Number.isInteger(criteria.min_age) || (criteria.min_age as number) < 0 || (criteria.min_age as number) > 120)) return 'Minimum age must be a whole number between 0 and 120.'
  if (criteria.max_age !== undefined && (!Number.isInteger(criteria.max_age) || (criteria.max_age as number) < 0 || (criteria.max_age as number) > 120)) return 'Maximum age must be a whole number between 0 and 120.'
  if (criteria.min_age !== undefined && criteria.max_age !== undefined && (criteria.min_age as number) > (criteria.max_age as number)) return 'Minimum age cannot exceed maximum age.'
  if (criteria.min_cgpa !== undefined && (criteria.cgpa_scale === undefined || (criteria.cgpa_scale as number) <= 0 || (criteria.cgpa_scale as number) > 100 || (criteria.min_cgpa as number) < 0 || (criteria.min_cgpa as number) > (criteria.cgpa_scale as number))) return 'Minimum CGPA must be within a positive grading scale (maximum scale 100).'
  if (criteria.graduation_year_min !== undefined && (!Number.isInteger(criteria.graduation_year_min) || (criteria.graduation_year_min as number) < 1950 || (criteria.graduation_year_min as number) > 2100)) return 'Minimum graduation year must be a valid year.'
  if (criteria.graduation_year_max !== undefined && (!Number.isInteger(criteria.graduation_year_max) || (criteria.graduation_year_max as number) < 1950 || (criteria.graduation_year_max as number) > 2100)) return 'Maximum graduation year must be a valid year.'
  if (criteria.graduation_year_min !== undefined && criteria.graduation_year_max !== undefined && (criteria.graduation_year_min as number) > (criteria.graduation_year_max as number)) return 'Graduation year range is invalid.'
  return null
}

const normalise = (value: string) => value.toLocaleLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ')
const levelNormalise = (value: string) => normalise(value).replace(/\b(level|lvl)\b/g, '').trim()

function ageOnDate(dateOfBirth: string, now: Date): number | null {
  const dob = new Date(`${dateOfBirth}T00:00:00Z`)
  if (Number.isNaN(dob.getTime()) || dob.getTime() > now.getTime()) return null
  let age = now.getUTCFullYear() - dob.getUTCFullYear()
  const beforeBirthday = now.getUTCMonth() < dob.getUTCMonth() || (now.getUTCMonth() === dob.getUTCMonth() && now.getUTCDate() < dob.getUTCDate())
  if (beforeBirthday) age -= 1
  return age
}

export function evaluateOpportunityEligibility(
  rawCriteria: unknown,
  academic: StudentAcademicProfile | null | undefined,
  privateProfile: StudentEligibilityProfile | null | undefined,
  now = new Date(),
 ): EligibilityResult {
  if (rawCriteria && typeof rawCriteria === 'object' && !Array.isArray(rawCriteria) && Object.keys(rawCriteria).length === 0) {
    return { status: 'needs_info', reasons: ['This listing has not been configured for profile-based screening yet.'], missing: ['Structured eligibility criteria'] }
  }
  const invalid = validateOpportunityEligibilityCriteria(rawCriteria)
  if (invalid) return { status: 'needs_info', reasons: [invalid], missing: [] }
  const criteria = rawCriteria as OpportunityEligibilityCriteria
  if (criteria.open_access === true) return { status: 'eligible', reasons: ['The organiser has published no profile-based access restrictions.', ...(criteria.manual_review || []).map(item => `Before continuing, confirm: ${item}`)], missing: [] }
  const reasons: string[] = []
  const missing: string[] = []
  const compareList = (
    key: keyof OpportunityEligibilityCriteria,
    label: string,
    candidate: string | null | undefined,
    normaliseValue = normalise,
  ) => {
    const allowed = criteria[key] as string[] | undefined
    if (!allowed?.length) return
    if (!candidate?.trim()) { missing.push(label); return }
    if (!allowed.some(value => normaliseValue(value) === normaliseValue(candidate))) reasons.push(`Your ${label.toLowerCase()} does not match this opportunity's requirement.`)
  }

  compareList('nationality_any','nationality',privateProfile?.nationality)
  compareList('residence_country_any','country of residence',privateProfile?.residence_country)
  compareList('university_any','university',academic?.university)
  compareList('faculty_any','faculty',privateProfile?.faculty)
  compareList('department_any','department',academic?.department)
  compareList('course_any','course',academic?.course)
  compareList('level_any','level',academic?.level,levelNormalise)
  compareList('study_stage_any','study stage',privateProfile?.study_stage)
  compareList('nysc_status_any','NYSC status',privateProfile?.nysc_status)
  compareList('enrollment_status_any','enrollment status',privateProfile?.enrollment_status)

  if (criteria.min_age !== undefined || criteria.max_age !== undefined) {
    const age = privateProfile?.date_of_birth ? ageOnDate(privateProfile.date_of_birth, now) : null
    if (age === null) missing.push('date of birth')
    else if ((criteria.min_age !== undefined && age < criteria.min_age) || (criteria.max_age !== undefined && age > criteria.max_age)) reasons.push(`Your age (${age}) is outside the allowed range.`)
  }
  if (criteria.min_cgpa !== undefined) {
    const cgpa = privateProfile?.cgpa
    const scale = privateProfile?.cgpa_scale
    if (cgpa === null || cgpa === undefined || !scale || scale <= 0) missing.push('CGPA and grading scale')
    else if ((cgpa / scale) * (criteria.cgpa_scale || scale) < criteria.min_cgpa) reasons.push('Your CGPA is below the required minimum after scale conversion.')
  }
  if (criteria.graduation_year_min !== undefined || criteria.graduation_year_max !== undefined) {
    const year = privateProfile?.graduation_year
    if (!year) missing.push('graduation year')
    else if ((criteria.graduation_year_min !== undefined && year < criteria.graduation_year_min) || (criteria.graduation_year_max !== undefined && year > criteria.graduation_year_max)) reasons.push('Your graduation year is outside the accepted range.')
  }

  if (reasons.length) return { status: 'not_eligible', reasons, missing }
  if (missing.length) return { status: 'needs_info', reasons: ['Complete the missing profile details to finish screening.'], missing }
  return {
    status: 'eligible',
    reasons: ['Your saved profile matches all structured requirements.', ...(criteria.manual_review || []).map(item => `Before applying, confirm: ${item}`)],
    missing: [],
  }
}

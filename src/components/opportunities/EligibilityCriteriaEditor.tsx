import { useEffect, useState } from 'react'
import { Save } from 'lucide-react'
import toast from 'react-hot-toast'
import {
  validateOpportunityEligibilityCriteria,
  type OpportunityEligibilityCriteria,
} from '@/lib/opportunityEligibility'

type Props = {
  criteria: OpportunityEligibilityCriteria | null
  onSave: (criteria: OpportunityEligibilityCriteria) => Promise<void>
}

type Draft = Record<string, string>

const csv = (value?: string[]) => value?.join(', ') || ''
const draftFrom = (criteria: OpportunityEligibilityCriteria | null): Draft => ({
  nationality_any: csv(criteria?.nationality_any),
  residence_country_any: csv(criteria?.residence_country_any),
  university_any: csv(criteria?.university_any),
  faculty_any: csv(criteria?.faculty_any),
  department_any: csv(criteria?.department_any),
  course_any: csv(criteria?.course_any),
  level_any: csv(criteria?.level_any),
  study_stage_any: csv(criteria?.study_stage_any),
  nysc_status_any: csv(criteria?.nysc_status_any),
  enrollment_status_any: csv(criteria?.enrollment_status_any),
  min_age: criteria?.min_age?.toString() || '',
  max_age: criteria?.max_age?.toString() || '',
  min_cgpa: criteria?.min_cgpa?.toString() || '',
  cgpa_scale: criteria?.cgpa_scale?.toString() || '',
  graduation_year_min: criteria?.graduation_year_min?.toString() || '',
  graduation_year_max: criteria?.graduation_year_max?.toString() || '',
  manual_review: criteria?.manual_review?.join('\n') || '',
  open_access: criteria?.open_access ? 'true' : '',
})

const list = (value: string) => value.split(',').map(item => item.trim()).filter(Boolean)
const number = (value: string) => value.trim() === '' ? undefined : Number(value)

export default function EligibilityCriteriaEditor({ criteria, onSave }: Props) {
  const [draft, setDraft] = useState<Draft>(() => draftFrom(criteria))
  const [saving, setSaving] = useState(false)

  useEffect(() => setDraft(draftFrom(criteria)), [criteria])

  const set = (key: string, value: string) => setDraft(current => ({ ...current, [key]: value }))
  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    const next: Record<string, unknown> = {}
    for (const key of ['nationality_any','residence_country_any','university_any','faculty_any','department_any','course_any','level_any','study_stage_any','nysc_status_any','enrollment_status_any']) {
      const values = list(draft[key] || '')
      if (values.length) next[key] = values
    }
    for (const key of ['min_age','max_age','min_cgpa','cgpa_scale','graduation_year_min','graduation_year_max']) {
      const value = number(draft[key] || '')
      if (value !== undefined) next[key] = value
    }
    if (draft.open_access === 'true') next.open_access = true
    const manual = (draft.manual_review || '').split('\n').map(value => value.trim()).filter(Boolean)
    if (manual.length) next.manual_review = manual

    const error = validateOpportunityEligibilityCriteria(next)
    if (error) return toast.error(error)
    setSaving(true)
    try {
      await onSave(next as OpportunityEligibilityCriteria)
    } finally {
      setSaving(false)
    }
  }

  const textField = (key: string, label: string, placeholder: string) => <label className="text-xs font-semibold">{label}<input className="input mt-1 w-full" value={draft[key] || ''} onChange={event => set(key,event.target.value)} placeholder={placeholder}/></label>
  const numericField = (key: string, label: string, placeholder: string) => <label className="text-xs font-semibold">{label}<input type="number" step="any" className="input mt-1 w-full" value={draft[key] || ''} onChange={event => set(key,event.target.value)} placeholder={placeholder}/></label>

  return <form onSubmit={save} className="mt-3 space-y-3 rounded-lg border border-outline-variant p-3">
    <p className="text-xs text-on-surface-variant">Add only requirements stated by the organiser. Separate multiple accepted values with commas. Leave a field blank when it is not a requirement.</p>
    <label className="flex items-start gap-2 rounded-lg border border-outline-variant p-3 text-xs"><input type="checkbox" checked={draft.open_access === 'true'} onChange={event => set('open_access',event.target.checked ? 'true' : '')} className="mt-0.5"/><span><strong>No profile restrictions published (open access)</strong><span className="mt-1 block text-on-surface-variant">Use only when the official organiser has not stated student, institution, age or other profile restrictions. You can still add registration, capacity or document checks below. This bypasses profile matching for this listing.</span></span></label>
    <div className="grid gap-3 sm:grid-cols-2">
      {textField('nationality_any','Accepted nationalities','Nigerian, Ghanaian')}
      {textField('residence_country_any','Accepted residence countries','Nigeria, Ghana')}
      {textField('university_any','Accepted universities','University of Lagos')}
      {textField('faculty_any','Accepted faculties','Engineering, Science')}
      {textField('department_any','Accepted departments','Computer Science')}
      {textField('course_any','Accepted courses','Computer Science, Software Engineering')}
      {textField('level_any','Accepted levels','300, 400, 500')}
      {textField('study_stage_any','Accepted study stages','undergraduate, masters, doctoral, recent_graduate')}
      {textField('nysc_status_any','Accepted NYSC statuses','completed, exempted')}
      {textField('enrollment_status_any','Accepted enrollment statuses','enrolled, recent_graduate')}
      {numericField('min_age','Minimum age','18')}
      {numericField('max_age','Maximum age','27')}
      {numericField('min_cgpa','Minimum CGPA','3.5')}
      {numericField('cgpa_scale','CGPA scale for minimum','5')}
      {numericField('graduation_year_min','Earliest graduation year','2024')}
      {numericField('graduation_year_max','Latest graduation year','2027')}
    </div>
    <label className="block text-xs font-semibold">Additional organiser/document checks (shown as warnings)<textarea rows={3} className="input mt-1 w-full" value={draft.manual_review || ''} onChange={event => set('manual_review',event.target.value)} placeholder={'One requirement per line, e.g.\nSigned institutional nomination letter\nProof of CAC registration'}/></label>
    <div className="flex justify-end"><button type="submit" className="btn-secondary text-xs" disabled={saving}><Save size={14}/>{saving ? 'Saving…' : 'Save screening rules'}</button></div>
  </form>
}

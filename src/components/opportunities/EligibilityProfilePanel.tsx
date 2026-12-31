import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { LockKeyhole, Save, UserRoundCheck } from 'lucide-react'
import toast from 'react-hot-toast'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/contexts/AuthContext'
import type { StudentEligibilityProfile } from '@/lib/opportunityEligibility'

const EMPTY: StudentEligibilityProfile = {
  faculty: '', nationality: '', residence_country: '', date_of_birth: '',
  study_stage: '', enrollment_status: '', cgpa: null, cgpa_scale: null,
  graduation_year: null, nysc_status: '',
}

export default function EligibilityProfilePanel() {
  const { user } = useAuth()
  const queryClient = useQueryClient()
  const [form, setForm] = useState<StudentEligibilityProfile>(EMPTY)
  const [saving, setSaving] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const { data, isLoading } = useQuery<StudentEligibilityProfile | null>({
    queryKey: ['student-eligibility-profile', user?.id],
    enabled: Boolean(user?.id),
    queryFn: async () => {
      const { data, error } = await supabase.from('student_eligibility_profiles').select('*').eq('user_id', user!.id).maybeSingle()
      if (error) throw error
      return data as StudentEligibilityProfile | null
    },
  })

  useEffect(() => {
    if (data) setForm({ ...EMPTY, ...data })
  }, [data])

  const set = (key: keyof StudentEligibilityProfile, value: string | number | null) => setForm(current => ({ ...current, [key]: value } as StudentEligibilityProfile))
  const save = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!user?.id) return
    if ((form.cgpa === null) !== (form.cgpa_scale === null)) return toast.error('Enter both your CGPA and its grading scale.')
    setSaving(true)
    try {
      const payload = {
        user_id: user.id,
        faculty: form.faculty?.trim() || null,
        nationality: form.nationality?.trim() || null,
        residence_country: form.residence_country?.trim() || null,
        date_of_birth: form.date_of_birth || null,
        study_stage: form.study_stage || null,
        enrollment_status: form.enrollment_status || null,
        cgpa: form.cgpa === null || form.cgpa === undefined ? null : Number(form.cgpa),
        cgpa_scale: form.cgpa_scale === null || form.cgpa_scale === undefined ? null : Number(form.cgpa_scale),
        graduation_year: form.graduation_year === null || form.graduation_year === undefined ? null : Number(form.graduation_year),
        nysc_status: form.nysc_status || null,
      }
      const { error } = await supabase.from('student_eligibility_profiles').upsert(payload, { onConflict: 'user_id' })
      if (error) throw error
      toast.success('Eligibility profile saved.')
      await queryClient.invalidateQueries({ queryKey: ['student-eligibility-profile', user.id] })
      setExpanded(false)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save your eligibility profile.')
    } finally {
      setSaving(false)
    }
  }

  const fields = [
    form.faculty, form.nationality, form.residence_country, form.date_of_birth, form.study_stage,
    form.enrollment_status, form.cgpa, form.graduation_year, form.nysc_status,
  ].filter(value => value !== null && value !== undefined && value !== '').length

  return <section id="eligibility-profile" className="surface mb-6 overflow-hidden">
    <button type="button" onClick={() => setExpanded(value => !value)} className="flex w-full items-center justify-between gap-3 p-4 text-left">
      <span className="flex items-center gap-3"><span className="rounded-lg bg-surface-container-high p-2"><UserRoundCheck size={18}/></span><span><span className="block text-sm font-bold">Your eligibility profile</span><span className="block text-xs text-on-surface-variant">{isLoading ? 'Loading profile…' : `${fields} profile details saved · private to your account`}</span></span></span>
      <span className="text-xs font-semibold text-primary">{expanded ? 'Close' : data ? 'Update details' : 'Add details'}</span>
    </button>
    {expanded && <form onSubmit={save} className="space-y-4 border-t border-outline-variant p-4">
      <p className="flex items-start gap-2 text-xs leading-5 text-on-surface-variant"><LockKeyhole size={14} className="mt-0.5 shrink-0"/> These details are stored in a private, account-owned table. They are used to compare your profile with each opportunity's structured requirements; they are not shown to other students or platform admins. Student-entered details are not document-verified.</p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className="text-xs font-semibold">Faculty<input className="input mt-1 w-full" maxLength={160} value={form.faculty || ''} onChange={e => set('faculty',e.target.value)} placeholder="e.g. Engineering"/></label>
        <label className="text-xs font-semibold">Nationality<input className="input mt-1 w-full" maxLength={100} value={form.nationality || ''} onChange={e => set('nationality',e.target.value)} placeholder="e.g. Nigerian"/></label>
        <label className="text-xs font-semibold">Country of residence<input className="input mt-1 w-full" maxLength={100} value={form.residence_country || ''} onChange={e => set('residence_country',e.target.value)} placeholder="e.g. Nigeria"/></label>
        <label className="text-xs font-semibold">Date of birth<input className="input mt-1 w-full" type="date" max={new Date().toISOString().slice(0,10)} value={form.date_of_birth || ''} onChange={e => set('date_of_birth',e.target.value)}/></label>
        <label className="text-xs font-semibold">Study stage<select className="input mt-1 w-full" value={form.study_stage || ''} onChange={e => set('study_stage',e.target.value)}><option value="">Choose if applicable</option><option value="undergraduate">Undergraduate</option><option value="masters">Master's</option><option value="doctoral">Doctoral</option><option value="recent_graduate">Recent graduate</option></select></label>
        <label className="text-xs font-semibold">Enrollment status<select className="input mt-1 w-full" value={form.enrollment_status || ''} onChange={e => set('enrollment_status',e.target.value)}><option value="">Choose status</option><option value="enrolled">Currently enrolled</option><option value="recent_graduate">Recent graduate</option><option value="not_enrolled">Not currently enrolled</option></select></label>
        <label className="text-xs font-semibold">CGPA<input className="input mt-1 w-full" type="number" min="0" max="100" step="0.001" value={form.cgpa ?? ''} onChange={e => set('cgpa',e.target.value === '' ? null : Number(e.target.value))} placeholder="e.g. 4.2"/></label>
        <label className="text-xs font-semibold">CGPA scale<input className="input mt-1 w-full" type="number" min="0.001" max="100" step="0.001" value={form.cgpa_scale ?? ''} onChange={e => set('cgpa_scale',e.target.value === '' ? null : Number(e.target.value))} placeholder="e.g. 5"/></label>
        <label className="text-xs font-semibold">Expected / actual graduation year<input className="input mt-1 w-full" type="number" min="1950" max="2100" step="1" value={form.graduation_year ?? ''} onChange={e => set('graduation_year',e.target.value === '' ? null : Number(e.target.value))} placeholder="e.g. 2027"/></label>
        <label className="text-xs font-semibold">NYSC status<select className="input mt-1 w-full" value={form.nysc_status || ''} onChange={e => set('nysc_status',e.target.value)}><option value="">Choose status</option><option value="not_started">Not started</option><option value="in_progress">In progress</option><option value="completed">Completed</option><option value="exempted">Exempted</option><option value="not_applicable">Not applicable</option></select></label>
      </div>
      <div className="flex justify-end"><button type="submit" className="btn-primary" disabled={saving || isLoading}><Save size={14}/>{saving ? 'Saving…' : 'Save eligibility profile'}</button></div>
    </form>}
  </section>
}

import { useEffect, useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowUpRight, Briefcase, CalendarDays, CheckCircle2, Clock3, ExternalLink, Filter, GraduationCap, Plus, Search, ShieldCheck, X, LockKeyhole } from 'lucide-react'
import toast from 'react-hot-toast'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/contexts/AuthContext'
import EligibilityProfilePanel from '@/components/opportunities/EligibilityProfilePanel'
import EligibilityCriteriaEditor from '@/components/opportunities/EligibilityCriteriaEditor'
import { evaluateOpportunityEligibility, type OpportunityEligibilityCriteria, type StudentEligibilityProfile } from '@/lib/opportunityEligibility'

const CATEGORIES = [
  ['all', 'All opportunities'],
  ['scholarship', 'Scholarships'],
  ['fellowship', 'Fellowships'],
  ['internship', 'Internships'],
  ['graduate_programme', 'Graduate programmes'],
  ['job', 'Jobs'],
  ['grant', 'Grants'],
  ['competition', 'Competitions & hackathons'],
  ['event', 'Events & lectures'],
  ['conference', 'Conferences'],
  ['workshop', 'Workshops'],
  ['volunteering', 'Volunteering'],
  ['other', 'Other'],
] as const
const categoryLabel = (value: string) => CATEGORIES.find(([key]) => key === value)?.[1] || 'Opportunity'
const dateLabel = (value: string | null) => value ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(value + 'T00:00:00Z')) : 'No deadline listed'
const EVENT_CATEGORIES = ['event', 'conference', 'workshop', 'competition']
const eventDateLabel = (startsAt: string | null, endsAt: string | null) => {
  if (!startsAt) return null
  const format = (value: string) => {
    const date = new Date(value)
    const localTime = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Lagos', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(date)
    const options: Intl.DateTimeFormatOptions = localTime === '00:00' || localTime === '23:59'
      ? { dateStyle: 'medium', timeZone: 'Africa/Lagos' }
      : { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Lagos' }
    return new Intl.DateTimeFormat(undefined, options).format(date)
  }
  const start = format(startsAt)
  return endsAt ? `${start} – ${format(endsAt)}` : start
}
const isSafeHttpUrl = (value: string) => { try { const url = new URL(value); return url.protocol === 'https:' || url.protocol === 'http:' } catch { return false } }
const isDeadlinePassed = (deadline: string | null) => {
  if (!deadline) return false
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
  return deadline < today
}
const isOpportunityExpired = (item: Pick<Opportunity, 'expires_at' | 'deadline' | 'starts_at' | 'ends_at'>) => {
  const eventEnded = Boolean(item.ends_at && new Date(item.ends_at).getTime() < Date.now()) || Boolean(!item.ends_at && item.starts_at && new Date(item.starts_at).getTime() < Date.now())
  return isDeadlinePassed(item.deadline) || isDeadlinePassed(item.expires_at) || eventEnded
}

type Opportunity = {
  id: string; submitted_by: string | null; university: string; title: string; organization: string
  category: string; summary: string; eligibility: string | null; location: string | null
  faculty: string | null; department: string | null; starts_at: string | null; ends_at: string | null
  has_source_url: boolean; deadline: string | null; expires_at: string | null
  status: 'pending_review' | 'published' | 'rejected' | 'closed' | 'removed'
  verification_note: string | null; created_at: string
  eligibility_criteria: OpportunityEligibilityCriteria | null
}

export default function CampusOpportunities() {
  const { user, profile } = useAuth()
  const queryClient = useQueryClient()
  const { data: isAdmin = false } = useQuery<boolean>({
    queryKey: ['platform-admin', user?.id],
    enabled: Boolean(user?.id),
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('is_platform_admin')
      if (error) throw error
      return data === true
    },
  })
  const [category, setCategory] = useState('all')
  const [search, setSearch] = useState('')
  const [showSubmit, setShowSubmit] = useState(false)
  const [mineOnly, setMineOnly] = useState(false)
  const [showExpired, setShowExpired] = useState(false)
  const [expiryTick, setExpiryTick] = useState(0)
  useEffect(() => {
    const interval = window.setInterval(() => setExpiryTick(value => value + 1), 60_000)
    return () => window.clearInterval(interval)
  }, [])
  const { data: eligibilityProfile = null } = useQuery<StudentEligibilityProfile | null>({
    queryKey: ['student-eligibility-profile', user?.id],
    enabled: Boolean(user?.id),
    queryFn: async () => {
      const { data, error } = await supabase.from('student_eligibility_profiles').select('*').eq('user_id', user!.id).maybeSingle()
      if (error) throw error
      return data as StudentEligibilityProfile | null
    },
  })
  const [audience, setAudience] = useState('university')
  const [saving, setSaving] = useState(false)
  const [reviewing, setReviewing] = useState<string | null>(null)
  const [openingLink, setOpeningLink] = useState<string | null>(null)
  const [form, setForm] = useState({ title: '', organization: '', category: 'scholarship', summary: '', eligibility: '', location: '', faculty: '', department: '', starts_at: '', ends_at: '', application_url: '', source_url: '', deadline: '' })

  const { data: opportunities = [], isLoading, error } = useQuery<Opportunity[]>({
    queryKey: ['campus-opportunities', profile?.university, user?.id, isAdmin],
    enabled: Boolean(user?.id && (profile?.university || isAdmin)),
    queryFn: async () => {
      const { data, error } = await supabase.from('campus_opportunities').select('id,submitted_by,university,title,organization,category,summary,eligibility,location,faculty,department,starts_at,ends_at,deadline,expires_at,status,verification_note,created_at,eligibility_criteria,has_source_url').order('created_at', { ascending: false }).limit(150)
      if (error) throw error
      return (data || []) as Opportunity[]
    },
  })

  const visible = useMemo(() => opportunities.filter(item => {
    if (mineOnly && item.submitted_by !== user?.id) return false
    if (item.status === 'published' && isOpportunityExpired(item) !== showExpired) return false
    if (category !== 'all' && item.category !== category) return false
    const term = search.trim().toLowerCase()
    return !term || [item.title, item.organization, item.summary, item.eligibility, item.location, item.faculty, item.department].some(value => value?.toLowerCase().includes(term))
  }), [opportunities, mineOnly, user?.id, category, search, showExpired, expiryTick])
  const published = visible.filter(item => item.status === 'published')
  const pending = visible.filter(item => item.status === 'pending_review')
  const myPendingCount = opportunities.filter(item => item.submitted_by === user?.id && item.status === 'pending_review').length

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!profile?.university && !(isAdmin && audience === 'national')) return toast.error('Add your university to your profile before submitting an opportunity.')
    if (!isSafeHttpUrl(form.application_url) || (form.source_url && !isSafeHttpUrl(form.source_url))) return toast.error('Use valid http or https links.')
    if (EVENT_CATEGORIES.includes(form.category) && !form.starts_at) return toast.error('Add the event start date and time.')
    if (form.starts_at && form.ends_at && new Date(form.ends_at) <= new Date(form.starts_at)) return toast.error('The event end must be after its start.')
    setSaving(true)
    try {
      const { error } = await supabase.from('campus_opportunities').insert({
        ...form,
        title: form.title.trim(), organization: form.organization.trim(), summary: form.summary.trim(),
        eligibility: form.eligibility.trim() || null, location: form.location.trim() || null,
        faculty: form.faculty.trim() || null, department: form.department.trim() || null,
        starts_at: form.starts_at ? new Date(form.starts_at).toISOString() : null,
        ends_at: form.ends_at ? new Date(form.ends_at).toISOString() : null,
        source_url: form.source_url.trim() || null, deadline: form.deadline || null,
        university: isAdmin && audience === 'national' ? 'All Nigerian Universities' : profile.university,
        submitted_by: user?.id, status: 'pending_review',
      })
      if (error) throw error
      toast.success('Submitted for verification. It will appear publicly after review.')
      setForm({ title: '', organization: '', category: 'scholarship', summary: '', eligibility: '', location: '', faculty: '', department: '', starts_at: '', ends_at: '', application_url: '', source_url: '', deadline: '' })
      setShowSubmit(false)
      setAudience('university')
      await queryClient.invalidateQueries({ queryKey: ['campus-opportunities'] })
    } catch (err: any) { toast.error(err.message || 'Could not submit this opportunity.') }
    finally { setSaving(false) }
  }

  const moderate = async (item: Opportunity, status: Opportunity['status']) => {
    if (!isAdmin || reviewing) return
    setReviewing(item.id)
    try {
      const { error } = await supabase.from('campus_opportunities').update({ status, verification_note: status === 'published' ? 'Source reviewed by Campus Plug.' : 'Not approved for publication.' }).eq('id', item.id)
      if (error) throw error
      toast.success(status === 'published' ? 'Opportunity verified and published.' : 'Submission rejected.')
      await queryClient.invalidateQueries({ queryKey: ['campus-opportunities'] })
    } catch (err: any) { toast.error(err.message || 'Review action failed.') }
    finally { setReviewing(null) }
  }

  const saveCriteria = async (item: Opportunity, criteria: OpportunityEligibilityCriteria) => {
    if (!isAdmin) return
    try {
      const { error } = await supabase.from('campus_opportunities').update({ eligibility_criteria: criteria }).eq('id', item.id)
      if (error) throw error
      toast.success('Structured eligibility criteria saved.')
      await queryClient.invalidateQueries({ queryKey: ['campus-opportunities'] })
    } catch (err: any) { toast.error(err.message || 'Could not save screening criteria.') }
  }

  const openOpportunityLink = async (item: Opportunity, kind: 'application' | 'source', privileged = isAdmin) => {
    const key = `${item.id}:${kind}`
    if (openingLink) return
    setOpeningLink(key)
    try {
      const response = privileged
        ? await supabase.rpc('get_campus_opportunity_links', { p_opportunity_id: item.id })
        : await supabase.rpc('get_eligible_campus_opportunity_links', { p_opportunity_id: item.id })
      const { data, error } = response
      if (error) throw error
      const row = (Array.isArray(data) ? data[0] : data) as { application_url?: string | null; source_url?: string | null } | null
      const url = kind === 'application' ? row?.application_url : row?.source_url
      if (!url) throw new Error(kind === 'source' ? 'No original source link is available.' : 'No application link is available.')
      window.location.assign(url)
    } catch (err: any) {
      toast.error(err.message || 'Campus Plug could not verify access to this link.')
      setOpeningLink(null)
    }
  }

  return <div className="content-width page-gutter py-6 sm:py-8">
    <header className="mb-7 overflow-hidden rounded-2xl border border-outline-variant bg-surface-container p-5 sm:p-7">
      <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="max-w-2xl">
          <p className="section-label flex items-center gap-2"><GraduationCap size={14}/> CAMPUS CAREERS & FUNDING</p>
          <h1 className="mt-2 text-3xl font-black tracking-tight sm:text-4xl">Campus Opportunities</h1>
          <p className="mt-2 text-sm leading-6 text-on-surface-variant">Find scholarships, fellowships, internships, jobs, competitions and campus events worth your time. Some listings are open to students across Nigerian universities; campus-only submissions stay within your university. Every community submission is reviewed before it goes public.</p>
        </div>
        <button type="button" onClick={() => setShowSubmit(value => !value)} className="btn-primary shrink-0"><Plus size={16}/> Share an opportunity</button>
      </div>
      <div className="mt-5 flex flex-wrap gap-2 text-xs">
        <span className="rounded-full border border-outline-variant bg-surface-container-high px-3 py-1.5 text-on-surface-variant"><ShieldCheck size={13} className="mr-1 inline"/> Review before publishing</span>
        <span className="rounded-full border border-outline-variant bg-surface-container-high px-3 py-1.5 text-on-surface-variant"><CalendarDays size={13} className="mr-1 inline"/> Deadline-aware listings</span>
        {myPendingCount > 0 && <span className="rounded-full border border-warning/30 bg-warning/10 px-3 py-1.5 text-warning">{myPendingCount} awaiting review</span>}
      </div>
    </header>

    <EligibilityProfilePanel />

    {showSubmit && <form onSubmit={submit} className="surface mb-7 space-y-4 p-5 sm:p-6">
      <div className="flex items-start justify-between gap-3"><div><h2 className="text-lg font-black">Submit an opportunity</h2><p className="text-xs text-on-surface-variant">Add the official application page and a source students can verify.</p></div><button type="button" className="icon-button" onClick={() => setShowSubmit(false)} aria-label="Close form"><X size={18}/></button></div>
      {isAdmin && <label className="block max-w-sm text-xs font-semibold">Who should see this after approval?<select className="input mt-1 w-full" value={audience} onChange={e => setAudience(e.target.value)}><option value="university">My university only</option><option value="national">All Nigerian universities</option></select></label>}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs font-semibold">Opportunity title<input required minLength={5} maxLength={180} className="input mt-1 w-full" value={form.title} onChange={e => setForm(v => ({ ...v, title: e.target.value }))} placeholder="e.g. Mastercard Foundation Scholars Program"/></label>
        <label className="text-xs font-semibold">Organisation<input required minLength={2} maxLength={160} className="input mt-1 w-full" value={form.organization} onChange={e => setForm(v => ({ ...v, organization: e.target.value }))} placeholder="Who is offering it?"/></label>
        <label className="text-xs font-semibold">Category<select className="input mt-1 w-full" value={form.category} onChange={e => setForm(v => ({ ...v, category: e.target.value }))}>{CATEGORIES.filter(([key]) => key !== 'all').map(([key,label]) => <option key={key} value={key}>{label}</option>)}</select></label>
        <label className="text-xs font-semibold">Application deadline<input type="date" min={new Date().toISOString().slice(0,10)} className="input mt-1 w-full" value={form.deadline} onChange={e => setForm(v => ({ ...v, deadline: e.target.value }))}/></label>
        {EVENT_CATEGORIES.includes(form.category) && <><label className="text-xs font-semibold">Event starts<input required type="datetime-local" className="input mt-1 w-full" value={form.starts_at} onChange={e => setForm(v => ({ ...v, starts_at: e.target.value }))}/></label><label className="text-xs font-semibold">Event ends (optional)<input type="datetime-local" className="input mt-1 w-full" value={form.ends_at} onChange={e => setForm(v => ({ ...v, ends_at: e.target.value }))}/></label></>}
        <label className="text-xs font-semibold sm:col-span-2">What is it about?<textarea required minLength={30} maxLength={2400} rows={3} className="input mt-1 w-full" value={form.summary} onChange={e => setForm(v => ({ ...v, summary: e.target.value }))} placeholder="Explain what applicants receive and what the programme involves."/></label>
        <label className="text-xs font-semibold sm:col-span-2">Who is eligible?<textarea maxLength={2400} rows={2} className="input mt-1 w-full" value={form.eligibility} onChange={e => setForm(v => ({ ...v, eligibility: e.target.value }))} placeholder="Eligibility, level, country, course or other requirements."/></label>
        <label className="text-xs font-semibold">Location / mode<input maxLength={160} className="input mt-1 w-full" value={form.location} onChange={e => setForm(v => ({ ...v, location: e.target.value }))} placeholder="Nigeria · Remote · Hybrid"/></label>
        <label className="text-xs font-semibold">Faculty (optional)<input maxLength={160} className="input mt-1 w-full" value={form.faculty} onChange={e => setForm(v => ({ ...v, faculty: e.target.value }))} placeholder="e.g. Faculty of Engineering"/></label>
        <label className="text-xs font-semibold">Department (optional)<input maxLength={160} className="input mt-1 w-full" value={form.department} onChange={e => setForm(v => ({ ...v, department: e.target.value }))} placeholder="e.g. Computer Science"/></label>
        <label className="text-xs font-semibold">Official application link<input required type="url" className="input mt-1 w-full" value={form.application_url} onChange={e => setForm(v => ({ ...v, application_url: e.target.value }))} placeholder="https://..."/></label>
        <label className="text-xs font-semibold sm:col-span-2">Source / announcement link<input type="url" className="input mt-1 w-full" value={form.source_url} onChange={e => setForm(v => ({ ...v, source_url: e.target.value }))} placeholder="https://official-organiser..."/></label>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3"><p className="max-w-xl text-xs text-on-surface-variant">Submissions are private until a Campus Plug reviewer verifies the details. Never pay an application fee to an unverified personal account.</p><button disabled={saving} className="btn-primary" type="submit">{saving ? 'Submitting…' : 'Submit for review'}</button></div>
    </form>}

    <section className="mb-5 flex flex-col gap-3 sm:flex-row">
      <label className="relative flex-1"><Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant"/><input className="input w-full pl-9" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search opportunities, organisations or eligibility…" aria-label="Search opportunities"/></label>
      <label className="flex items-center gap-2"><Filter size={15} className="text-on-surface-variant"/><select className="input min-w-44" value={category} onChange={e => setCategory(e.target.value)} aria-label="Filter by category">{CATEGORIES.map(([key,label]) => <option key={key} value={key}>{label}</option>)}</select></label>
      <button type="button" onClick={() => setMineOnly(value => !value)} className={mineOnly ? 'btn-primary' : 'btn-secondary'}>{mineOnly ? 'Showing my submissions' : 'My submissions'}</button>
      <button type="button" onClick={() => setShowExpired(value => !value)} className={showExpired ? 'btn-primary' : 'btn-secondary'}>{showExpired ? 'Showing expired' : 'Show expired'}</button>
    </section>

    {error && <div role="alert" className="surface border-error/30 p-4 text-sm text-error">Could not load opportunities: {(error as Error).message}</div>}
    {isLoading && <div className="grid gap-4 md:grid-cols-2"><div className="skeleton h-52 rounded-xl"/><div className="skeleton h-52 rounded-xl"/></div>}
    {!isLoading && !error && visible.length === 0 && <div className="surface flex flex-col items-center px-5 py-12 text-center"><Briefcase size={30} className="mb-3 text-primary"/><h2 className="font-bold">{mineOnly ? 'No submissions yet' : 'No matching opportunities yet'}</h2><p className="mt-1 max-w-md text-sm text-on-surface-variant">{mineOnly ? 'Share a genuine opportunity with your campus community.' : 'Try another search or category. New verified opportunities will appear here.'}</p></div>}

    {pending.length > 0 && <section className="mb-7"><h2 className="mb-3 flex items-center gap-2 text-lg font-black"><Clock3 size={17}/> Awaiting review</h2><div className="grid gap-3 md:grid-cols-2">{pending.map(item => <article key={item.id} className="surface border-warning/30 p-4"><div className="mb-2 flex items-center justify-between gap-2"><span className="tag tag-yellow">Pending review</span><span className="text-[11px] text-on-surface-variant">{eventDateLabel(item.starts_at, item.ends_at) || dateLabel(item.deadline)}</span></div><h3 className="font-bold">{item.title}</h3><p className="text-xs text-on-surface-variant">{item.organization} · {categoryLabel(item.category)}</p><p className="mt-2 line-clamp-3 text-sm text-on-surface-variant">{item.summary}</p>{isAdmin && <div className="mt-3 space-y-2">
{item.has_source_url && <button type="button" disabled={openingLink === `${item.id}:source`} onClick={() => void openOpportunityLink(item,'source',isAdmin || item.submitted_by === user?.id)} className="btn-secondary text-xs"><ExternalLink size={13}/>{openingLink === `${item.id}:source` ? 'Checking source…' : 'Open original source'}</button>}
<EligibilityCriteriaEditor criteria={item.eligibility_criteria} onSave={criteria => saveCriteria(item,criteria)}/>
  <div className="flex gap-2"><button disabled={reviewing === item.id || !item.eligibility_criteria || Object.keys(item.eligibility_criteria).length === 0} onClick={() => void moderate(item,'published')} className="btn-primary text-xs"><CheckCircle2 size={14}/> Verify & publish</button><button disabled={reviewing === item.id} onClick={() => void moderate(item,'rejected')} className="btn-secondary text-xs">Reject</button></div>
  {(!item.eligibility_criteria || Object.keys(item.eligibility_criteria).length === 0) && <p className="text-[11px] text-warning">Add and save structured criteria before publishing.</p>}
</div>}</article>)}</div></section>}

    {published.length > 0 && <section><div className="mb-3 flex items-center justify-between"><h2 className="text-lg font-black">{showExpired ? 'Expired opportunities' : mineOnly ? 'My published opportunities' : 'Verified opportunities'}</h2><span className="text-xs text-on-surface-variant">{published.length} found</span></div><div className="grid gap-4 lg:grid-cols-2">{published.map(item => { const eventEnded = Boolean(item.ends_at && new Date(item.ends_at).getTime() < Date.now()) || Boolean(!item.ends_at && item.starts_at && new Date(item.starts_at).getTime() < Date.now()); const expired = isOpportunityExpired(item); return <article key={item.id} className="surface surface-interactive flex flex-col p-5"><div className="mb-3 flex items-center justify-between gap-2"><span className="tag tag-purple">{categoryLabel(item.category)}</span><span className="flex items-center gap-1 text-xs text-on-surface-variant">{expired ? <><Clock3 size={13}/> {eventEnded ? 'Event ended' : item.deadline ? 'Deadline passed' : 'Needs re-verification'}</> : <><ShieldCheck size={13} className="text-success"/> Verified listing</>}</span></div><h3 className="text-lg font-black leading-snug">{item.title}</h3><p className="mt-1 text-sm font-semibold text-primary">{item.organization}</p><p className="mt-3 flex-1 whitespace-pre-wrap text-sm leading-6 text-on-surface-variant">{item.summary}</p>{(item.faculty || item.department) && <p className="mt-2 text-xs font-semibold text-on-surface-variant">{[item.faculty, item.department].filter(Boolean).join(' · ')}</p>}{item.eligibility && <div className="mt-3 rounded-lg bg-surface-container-high p-3"><p className="mb-1 text-[10px] font-bold uppercase tracking-wide text-on-surface-variant">Eligibility</p><p className="text-xs leading-5">{item.eligibility}</p></div>}{(() => { const result = evaluateOpportunityEligibility(item.eligibility_criteria, profile, eligibilityProfile); return <div className="mt-3 rounded-lg border border-outline-variant bg-surface-container-high p-3">
  <div className="flex items-center justify-between gap-2"><p className="text-[10px] font-bold uppercase tracking-wide text-on-surface-variant">Your profile match</p><span className={result.status === 'eligible' ? 'rounded-full border border-success/30 bg-success/10 px-2 py-1 text-success' : result.status === 'not_eligible' ? 'rounded-full border border-error/30 bg-error/10 px-2 py-1 text-error' : 'rounded-full border border-warning/30 bg-warning/10 px-2 py-1 text-warning'}>{result.status === 'eligible' ? 'Eligible' : result.status === 'not_eligible' ? 'Not eligible' : 'More information needed'}</span></div>
  <ul className="mt-2 space-y-1 text-xs leading-5 text-on-surface-variant">{result.reasons.map((reason,index) => <li key={index}>{reason}</li>)}{result.missing.length > 0 && <li>Missing: {result.missing.join(', ')}.</li>}</ul>
  {result.status === 'needs_info' && result.missing.some(field => field !== 'Structured eligibility criteria') && <a href="#eligibility-profile" className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-primary">Update your profile <ArrowUpRight size={12}/></a>}
  <p className="mt-2 text-[10px] text-on-surface-variant">Profile matching is a screening aid. Student-entered details are not proof documents; the organiser makes the final eligibility decision.</p>
</div> })()}<div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-on-surface-variant">{(eventDateLabel(item.starts_at, item.ends_at) || item.deadline) && <span><CalendarDays size={13} className="mr-1 inline"/>{eventDateLabel(item.starts_at, item.ends_at) || (item.deadline ? `Apply by ${dateLabel(item.deadline)}` : item.expires_at ? `Availability checked through ${dateLabel(item.expires_at)}` : 'No expiry date listed')}</span>}{item.location && <span>{item.location}</span>}</div><div className="mt-4 flex flex-wrap gap-2">{expired ? <span className="tag tag-yellow">{eventEnded ? 'Event ended' : item.deadline ? 'Applications closed' : 'Listing needs re-verification'}</span> : (() => { const result = evaluateOpportunityEligibility(item.eligibility_criteria, profile, eligibilityProfile); return result.status === 'eligible' ? <button type="button" disabled={openingLink === `${item.id}:application`} onClick={() => void openOpportunityLink(item,'application')} className="btn-primary">{openingLink === `${item.id}:application` ? 'Checking eligibility…' : EVENT_CATEGORIES.includes(item.category) ? 'Continue to event' : 'Continue to application'} <ExternalLink size={14}/></button> : <span className="inline-flex items-center gap-1 text-xs text-on-surface-variant"><LockKeyhole size={13}/>{result.status === 'not_eligible' ? 'Application link locked: profile does not meet the requirements.' : result.missing.includes('Structured eligibility criteria') ? 'Application link locked: screening criteria are not configured yet.' : result.missing.length > 0 ? 'Application link locked: add the missing profile details.' : 'Application link locked: manual eligibility review is still required.'}</span> })()}{item.has_source_url && (isAdmin || (!expired && evaluateOpportunityEligibility(item.eligibility_criteria, profile, eligibilityProfile).status === 'eligible')) && <button type="button" disabled={openingLink === `${item.id}:source`} onClick={() => void openOpportunityLink(item,'source',isAdmin)} className="btn-secondary">{openingLink === `${item.id}:source` ? 'Checking source…' : 'Original source'} <ArrowUpRight size={14}/></button>}{isAdmin && <div className="basis-full"><EligibilityCriteriaEditor criteria={item.eligibility_criteria} onSave={criteria => saveCriteria(item,criteria)}/></div>}{isAdmin && <button type="button" onClick={() => void moderate(item,'closed')} className="btn-secondary">Close listing</button>}</div></article> })}</div></section>}
  </div>
}

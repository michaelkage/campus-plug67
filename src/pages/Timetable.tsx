/* eslint-disable no-hardcoded-colors/no-hardcoded-colors */
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CalendarDays, Clock3, MapPin, BookOpen, ExternalLink, FileText, ShieldCheck, AlertCircle, Plus, Pencil, X, CheckCircle2, Users, Copy } from 'lucide-react'
import toast from 'react-hot-toast'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/contexts/AuthContext'
import { findPossibleClassUpdate, parseAcademicGroupMessage, parseAcademicGroupMessageBatch } from '@/lib/academicMessageParser'
import { departmentSessions as fetchDepartmentSessions, getDepartmentToken, type DepartmentSession } from '@/lib/departmentApi'

type SessionStatus = 'scheduled' | 'cancelled' | 'completed'
type VerificationStatus = 'provisional' | 'confirmed'
type SessionRow = {
  id: string
  university: string
  department: string | null
  programme: string | null
  level: string | null
  course_code: string
  title: string
  lecturer: string | null
  starts_at: string
  ends_at: string | null
  venue: string | null
  attendance_required: boolean
  attendance_notes: string | null
  attendance_url: string | null
  class_url: string | null
  drive_url: string | null
  materials_url: string | null
  status: SessionStatus
  verification_status: VerificationStatus
  source?: 'campus' | 'department'
  attendance_status?: string | null
}
type SessionForm = Omit<SessionRow, 'id' | 'starts_at' | 'ends_at' | 'university'> & {
  id?: string
  starts_at: string
  ends_at: string
}
const emptyForm: SessionForm = {
  department: '', programme: '', level: '', course_code: '', title: '', lecturer: '',
  starts_at: '', ends_at: '', venue: '', attendance_required: false, attendance_notes: '', attendance_url: '',
  class_url: '', drive_url: '', materials_url: '', status: 'scheduled',
  verification_status: 'provisional',
}
const localDateTime = (value: string) => {
  if (!value) return ''
  const date = new Date(value)
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset())
  return date.toISOString().slice(0, 16)
}
const displayDate = (value: string) => new Date(value).toLocaleString('en-NG', {
  weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
  hour: 'numeric', minute: '2-digit',
})
const safeUrl = (value: string | null | undefined) => {
  if (!value?.trim()) return null
  try {
    const url = new URL(value.trim())
    return ['http:', 'https:'].includes(url.protocol) ? url.toString() : null
  } catch {
    return null
  }
}

export default function Timetable() {
  const { profile, user } = useAuth()
  const qc = useQueryClient()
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
  const [query, setQuery] = useState('')
  const [showEditor, setShowEditor] = useState(false)
  const [form, setForm] = useState<SessionForm>(emptyForm)
  const [sourceMessage, setSourceMessage] = useState('')
  const [sourceGroup, setSourceGroup] = useState('')
  const [parseWarnings, setParseWarnings] = useState<string[]>([])
  const [batchForms, setBatchForms] = useState<SessionForm[]>([])
  const [batchWarnings, setBatchWarnings] = useState<string[]>([])
  const [updateSuggestions, setUpdateSuggestions] = useState<Array<{ index: number; existing: SessionRow }>>([])
  const [singleUpdateSuggestion, setSingleUpdateSuggestion] = useState<SessionRow | null>(null)
  const [parseSummary, setParseSummary] = useState<string[]>([])
  const [saving, setSaving] = useState(false)

  const { data: campusSessions = [], isLoading, isError, refetch } = useQuery<SessionRow[]>({
    queryKey: ['academic-class-sessions', profile?.university],
    enabled: Boolean(profile?.university),
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from('academic_class_sessions')
        .select('*')
        .eq('university', profile?.university)
        .gte('starts_at', new Date(Date.now() - 7 * 86400000).toISOString())
        .lte('starts_at', new Date(Date.now() + 180 * 86400000).toISOString())
        .order('starts_at', { ascending: true })
        .limit(120)
      if (error) throw error
      return (data || []) as SessionRow[]
    },
    staleTime: 30_000,
    refetchInterval: 60_000,
  })

  const { data: academicDirectory = [] } = useQuery<Array<{ faculty: string; department: string }>>({
    queryKey: ['academic-directory', profile?.university],
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc('get_my_academic_directory')
      if (error) throw error
      return data || []
    },
    enabled: Boolean(profile?.university),
    staleTime: 5 * 60_000,
  })
  const facultyOptions = [...new Set(academicDirectory.map(item => item.faculty).filter(Boolean))]
  const programmeOptions = academicDirectory.filter(item => item.faculty === form.department).map(item => item.department)

  const {
    data: departmentClassSessions = [],
    isLoading: departmentSessionsLoading,
    isError: departmentSessionsError,
    refetch: refetchDepartmentSessions,
  } = useQuery<DepartmentSession[]>({
    queryKey: ['department-class-sessions', user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      if (!getDepartmentToken()) return []
      const result = await fetchDepartmentSessions()
      return result.sessions
    },
    staleTime: 30_000,
    refetchInterval: 60_000,
    retry: false,
  })

  const sessions = useMemo<SessionRow[]>(() => [
    ...campusSessions.map(item => ({ ...item, source: 'campus' as const })),
    ...departmentClassSessions.filter(item => new Date(item.starts_at).getTime() >= Date.now() - 7 * 86400000).map(item => ({
      id: `department-${item.id}`,
      university: profile?.university || '',
      department: profile?.department || null,
      programme: profile?.course || null,
      level: profile?.level || null,
      course_code: item.course_code,
      title: item.title,
      lecturer: null,
      starts_at: item.starts_at,
      ends_at: item.ends_at,
      venue: item.venue,
      attendance_required: true,
      attendance_notes: null,
      attendance_url: null,
      class_url: null,
      drive_url: null,
      materials_url: null,
      status: (['scheduled', 'cancelled', 'completed'].includes(item.status) ? item.status : 'scheduled') as SessionStatus,
      verification_status: 'confirmed' as VerificationStatus,
      source: 'department' as const,
      attendance_status: item.attendance_status,
    })),
  ].sort((a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime()), [campusSessions, departmentClassSessions, profile])

  useEffect(() => {
    if (!profile?.university) return
    const channel = supabase.channel('academic-timetable')
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'academic_class_sessions',
      }, () => {
        void qc.invalidateQueries({ queryKey: ['academic-class-sessions', profile.university] })
      })
      .subscribe()
    return () => { void supabase.removeChannel(channel) }
  }, [profile?.university, qc])

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase()
    if (!term) return sessions
    return sessions.filter(item =>
      [item.course_code, item.title, item.lecturer, item.venue, item.department, item.programme]
        .some(value => value?.toLowerCase().includes(term)),
    )
  }, [sessions, query])

  const openNew = () => {
    setForm({ ...emptyForm, department: profile?.department || '', programme: profile?.course || '' })
    setSourceMessage('')
    setSourceGroup('')
    setParseWarnings([])
    setBatchForms([])
    setBatchWarnings([])
    setUpdateSuggestions([])
    setSingleUpdateSuggestion(null)
    setParseSummary([])
    setShowEditor(true)
  }
  const openEdit = (item: SessionRow) => {
    setForm({
      id: item.id,
      department: item.department || '',
      programme: item.programme || '',
      level: item.level || '',
      course_code: item.course_code,
      title: item.title,
      lecturer: item.lecturer || '',
      starts_at: localDateTime(item.starts_at),
      ends_at: item.ends_at ? localDateTime(item.ends_at) : '',
      venue: item.venue || '',
      attendance_required: item.attendance_required,
      attendance_notes: item.attendance_notes || '',
      attendance_url: item.attendance_url || '',
      class_url: item.class_url || '',
      drive_url: item.drive_url || '',
      materials_url: item.materials_url || '',
      status: item.status,
      verification_status: item.verification_status,
    })
    setSourceMessage('')
    setSourceGroup('')
    setParseWarnings([])
    setBatchForms([])
    setBatchWarnings([])
    setShowEditor(true)
  }
  const setField = <K extends keyof SessionForm>(key: K, value: SessionForm[K]) =>
    setForm(current => ({ ...current, [key]: value }))

  const parseSourceAnnouncement = () => {
    const batch = parseAcademicGroupMessageBatch(sourceMessage)
    if (batch.sessions.length > 1) {
      const common = { department: form.department || '', programme: form.programme || '', level: form.level || '' }
      const next = batch.sessions.map(({ fields }) => ({
        ...emptyForm,
        ...common,
        course_code: fields.course_code || '',
        title: fields.title || '',
        lecturer: fields.lecturer || '',
        venue: fields.venue || '',
        starts_at: fields.starts_at || '',
        ends_at: fields.ends_at || '',
        attendance_required: fields.attendance_required ?? false,
        attendance_notes: fields.attendance_notes || '',
        attendance_url: fields.attendance_url || '',
        class_url: fields.class_url || '',
        drive_url: fields.drive_url || '',
        materials_url: fields.materials_url || '',
        status: fields.status || 'scheduled',
        verification_status: 'provisional' as VerificationStatus,
      }))
      setBatchForms(next)
      setUpdateSuggestions(next.flatMap((item, index) => { const match = findPossibleClassUpdate(item, campusSessions); return match ? [{ index, existing: match as SessionRow }] : [] }))
      setSingleUpdateSuggestion(null)
      setParseSummary(batch.sessions.map(({ fields }) => {
        const when = fields.starts_at ? displayDate(fields.starts_at) + (fields.ends_at ? ' – ' + new Date(fields.ends_at).toLocaleTimeString('en-NG',{hour:'numeric',minute:'2-digit'}) : '') : 'date/time needs confirmation'
        return (fields.course_code || 'Class') + ': ' + when + (fields.venue ? ' at ' + fields.venue : '') + (fields.attendance_required ? '. Attendance required' : '') + '. Add this to the timetable?'
      }))
      setBatchWarnings([...batch.warnings, ...batch.sessions.flatMap((session, index) => session.warnings.map(warning => `Class ${index + 1}: ${warning}`))])
      setParseWarnings([])
      toast.success(`${next.length} class updates extracted. Review each one below.`)
      return
    }
    setBatchForms([])
    setBatchWarnings([])
    const parsed = batch.sessions[0] || parseAcademicGroupMessage(sourceMessage)
    const fields = parsed.fields
    setSingleUpdateSuggestion(findPossibleClassUpdate(fields, campusSessions) as SessionRow | null)
    const when = fields.starts_at ? displayDate(fields.starts_at) + (fields.ends_at ? ' – ' + new Date(fields.ends_at).toLocaleTimeString('en-NG',{hour:'numeric',minute:'2-digit'}) : '') : 'date/time needs confirmation'
    setParseSummary([(fields.course_code || 'Class') + ': ' + when + (fields.venue ? ' at ' + fields.venue : '') + (fields.attendance_required ? '. Attendance required' : '') + '. Add this to the timetable?'])
    if (fields.course_code) setField('course_code', fields.course_code)
    if (fields.title) setField('title', fields.title)
    if (fields.lecturer) setField('lecturer', fields.lecturer)
    if (fields.venue) setField('venue', fields.venue)
    if (fields.starts_at) setField('starts_at', fields.starts_at)
    if (fields.ends_at) setField('ends_at', fields.ends_at)
    if (fields.attendance_required !== undefined) setField('attendance_required', fields.attendance_required)
    if (fields.attendance_notes) setField('attendance_notes', fields.attendance_notes)
    if (fields.attendance_url) setField('attendance_url', fields.attendance_url)
    if (fields.class_url) setField('class_url', fields.class_url)
    if (fields.drive_url) setField('drive_url', fields.drive_url)
    if (fields.materials_url) setField('materials_url', fields.materials_url)
    if (fields.status) setField('status', fields.status)
    setParseWarnings([...batch.warnings, ...parsed.warnings])
    toast.success('Message scanned. Review every field before publishing.')
  }

  const updateBatchField = <K extends keyof SessionForm>(index: number, key: K, value: SessionForm[K]) => {
    setBatchForms(current => current.map((item, itemIndex) => itemIndex === index ? { ...item, [key]: value } : item))
  }

  const buildWorkflowPayload = (item: SessionForm) => ({
    ...(item.id ? { id: item.id } : {}),
    university: profile?.university,
    department: item.department || null,
    programme: item.programme || null,
    level: item.level || null,
    course_code: item.course_code.trim().toUpperCase(),
    title: item.title.trim(),
    lecturer: item.lecturer || null,
    starts_at: new Date(item.starts_at).toISOString(),
    ends_at: item.ends_at ? new Date(item.ends_at).toISOString() : null,
    venue: item.venue || null,
    attendance_required: item.attendance_required,
    attendance_notes: item.attendance_notes || null,
    attendance_url: safeUrl(item.attendance_url),
    class_url: safeUrl(item.class_url),
    drive_url: safeUrl(item.drive_url),
    materials_url: safeUrl(item.materials_url),
    status: item.status,
    verification_status: item.verification_status,
  })

  const saveBatch = async () => {
    if (!profile?.university) return toast.error('Your profile needs a university before publishing class updates.')
    if (sourceMessage.length > 12000) return toast.error('The source message is too long (12,000 characters max).')
    if (!batchForms.length || batchForms.length > 30) return toast.error('A batch must contain between 1 and 30 classes.')
    for (const [index, item] of batchForms.entries()) {
      if (!item.course_code.trim() || !item.title.trim() || !item.starts_at) return toast.error(`Class ${index + 1}: course code, title and start time are required.`)
      if (item.ends_at && new Date(item.ends_at) <= new Date(item.starts_at)) return toast.error(`Class ${index + 1}: end time must be after start time.`)
      for (const [label, value] of [['Attendance form link', item.attendance_url], ['Class link', item.class_url], ['Drive link', item.drive_url], ['Materials link', item.materials_url]] as const) {
        if (value.trim() && !safeUrl(value)) return toast.error(`Class ${index + 1}: ${label} must be a valid http or https link.`)
      }
    }
    setSaving(true)
    try {
      const { data, error } = await (supabase as any).rpc('save_academic_class_sessions_batch', {
        p_payloads: batchForms.map(buildWorkflowPayload),
        p_source_message: sourceMessage.trim() || null,
        p_source_group: sourceGroup.trim() || null,
      })
      if (error) throw error
      if (!Array.isArray(data) || data.length !== batchForms.length) throw new Error('The batch was not fully saved.')
      await qc.invalidateQueries({ queryKey: ['academic-class-sessions', profile.university] })
      setShowEditor(false)
      setBatchForms([])
      toast.success(`All ${data.length} class updates published together.`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not publish the class batch')
    } finally {
      setSaving(false)
    }
  }

  const copyWorkflowPayload = async () => {
    if (batchForms.length > 1) {
      if (!profile?.university || batchForms.some(item => !item.course_code.trim() || !item.title.trim() || !item.starts_at)) {
        toast.error('Complete each class code, title and start time before copying the batch.')
        return
      }
      if (batchForms.some(item => item.ends_at && new Date(item.ends_at) <= new Date(item.starts_at))) {
        toast.error('Every class end time must be after its start time.')
        return
      }
      try {
        await navigator.clipboard.writeText(JSON.stringify(batchForms.map(buildWorkflowPayload), null, 2))
        toast.success(`Copied ${batchForms.length} reviewed class updates as one workflow batch.`)
      } catch { toast.error('Clipboard access is unavailable. Check browser permissions and try again.') }
      return
    }
    if (!profile?.university || !form.course_code.trim() || !form.title.trim() || !form.starts_at) {
      toast.error('Add the university, course code, title and start time first.')
      return
    }
    if (form.ends_at && new Date(form.ends_at) <= new Date(form.starts_at)) {
      toast.error('End time must be after the start time.')
      return
    }
    const payload = {
      ...(form.id ? { id: form.id } : {}),
      university: profile.university,
      department: form.department || null,
      programme: form.programme || null,
      level: form.level || null,
      course_code: form.course_code.trim().toUpperCase(),
      title: form.title.trim(),
      lecturer: form.lecturer || null,
      starts_at: new Date(form.starts_at).toISOString(),
      ends_at: form.ends_at ? new Date(form.ends_at).toISOString() : null,
      venue: form.venue || null,
      attendance_required: form.attendance_required,
      attendance_notes: form.attendance_notes || null,
      attendance_url: safeUrl(form.attendance_url),
      class_url: safeUrl(form.class_url),
      drive_url: safeUrl(form.drive_url),
      materials_url: safeUrl(form.materials_url),
      status: form.status,
      verification_status: form.verification_status,
    }
    try {
      await navigator.clipboard.writeText(JSON.stringify(payload, null, 2))
      toast.success('Workflow JSON copied. Paste it into GitHub Actions → Publish academic timetable updates.')
    } catch {
      toast.error('Clipboard access is unavailable. Check browser permissions and try again.')
    }
  }

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (batchForms.length > 1) { await saveBatch(); return }
    if (!profile?.university) return toast.error('Your profile needs a university before publishing class updates.')
    if (!form.course_code.trim() || !form.title.trim() || !form.starts_at) {
      return toast.error('Course code, class title and start time are required.')
    }
    if (form.ends_at && new Date(form.ends_at) <= new Date(form.starts_at)) {
      return toast.error('End time must be after the start time.')
    }
    if (sourceMessage.length > 12000) return toast.error('The source message is too long (12,000 characters max).')
    for (const [label, value] of [['Attendance form link', form.attendance_url], ['Class link', form.class_url], ['Drive link', form.drive_url], ['Materials link', form.materials_url]] as const) {
      if (value.trim() && !safeUrl(value)) return toast.error(`${label} must be a valid http or https link.`)
    }

    setSaving(true)
    try {
      const payload = {
        ...form,
        university: profile.university,
        starts_at: new Date(form.starts_at).toISOString(),
        ends_at: form.ends_at ? new Date(form.ends_at).toISOString() : null,
        attendance_url: safeUrl(form.attendance_url),
        class_url: safeUrl(form.class_url),
        drive_url: safeUrl(form.drive_url),
        materials_url: safeUrl(form.materials_url),
      }
      const { data, error } = await (supabase as any).rpc('save_academic_class_session', {
        p_payload: payload,
        p_source_message: sourceMessage.trim() || null,
        p_source_group: sourceGroup.trim() || null,
      })
      if (error) throw error
      if (!data?.id) throw new Error('The timetable update was not saved.')
      await qc.invalidateQueries({ queryKey: ['academic-class-sessions', profile.university] })
      setShowEditor(false)
      toast.success(form.id ? 'Class timetable updated' : 'Class added to the timetable')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not save the class update')
    } finally {
      setSaving(false)
    }
  }

  if (!profile?.university) {
    return <main className="page-shell"><div className="surface p-8 text-center"><BookOpen className="mx-auto mb-3 text-primary" size={28}/><h1 className="text-xl font-black">Set your university first</h1><p className="mt-2 text-sm text-on-surface-variant">Your timetable is scoped to your campus. Add your university in your profile to see class updates.</p></div></main>
  }

  return (
    <main className="page-shell space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="section-label">Academic workspace</p>
          <h1 className="page-title flex items-center gap-3"><CalendarDays className="text-primary" size={28}/> Class timetable</h1>
          <p className="page-subtitle">Class times, venues, attendance requirements and the links your course group shares.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-secondary" onClick={() => { void refetch(); void refetchDepartmentSessions() }}><Clock3 size={15}/> Refresh</button>
          {isAdmin && <button type="button" className="btn-primary" onClick={openNew}><Plus size={16}/> Add class update</button>}
        </div>
      </header>

      {departmentSessionsError && getDepartmentToken() && (
        <p className="rounded-lg border border-outline-variant bg-surface-container p-3 text-xs text-on-surface-variant">
          Department classes could not refresh. Your main Campus Plug timetable is still available; open Department Plug to reconnect.
          <Link to="/department" className="ml-1 font-bold text-primary underline">Reconnect</Link>
        </p>
      )}

      {isAdmin && (
        <section className="surface flex flex-col gap-2 border-l-2 border-primary p-4 sm:flex-row sm:items-center sm:justify-between">
          <div><p className="text-sm font-bold">Admin publishing is enabled</p><p className="mt-1 text-xs text-on-surface-variant">Paste or forward an announcement to prepare a review draft. Nothing changes until you approve it. The original message is kept in a private audit record.</p></div>
          <span className="inline-flex items-center gap-1 text-xs font-bold text-primary"><ShieldCheck size={14}/> Admin only</span>
        </section>
      )}

      <div className="surface flex flex-col gap-3 p-3 sm:flex-row sm:items-center">
        <label className="sr-only" htmlFor="timetable-search">Search timetable</label>
        <input id="timetable-search" className="input min-w-0 flex-1" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search course, lecturer, venue…"/>
        <span className="text-xs text-on-surface-variant">{filtered.length} class{filtered.length === 1 ? '' : 'es'} · {profile.university}</span>
      </div>

      {isLoading && departmentSessionsLoading ? <div className="surface p-8 text-center text-sm text-on-surface-variant">Loading your campus timetable…</div>
        : isError ? <div className="surface p-8 text-center"><AlertCircle className="mx-auto mb-2 text-error"/><p className="text-sm">Could not load the timetable.</p><button className="btn-secondary mt-3" onClick={() => refetch()}>Try again</button></div>
        : filtered.length === 0 ? <div className="surface p-10 text-center"><CalendarDays className="mx-auto mb-3 text-on-surface-variant/50" size={30}/><h2 className="font-bold">{query ? 'No matching classes' : 'Nothing scheduled yet'}</h2><p className="mt-2 text-sm text-on-surface-variant">{query ? 'Try another course code, lecturer or venue.' : 'When your class announcements are added, they will appear here.'}</p></div>
        : <div className="space-y-3">
          {filtered.map(item => (
            <article key={item.id} className={`surface overflow-hidden p-4 sm:p-5 ${item.status === 'cancelled' ? 'opacity-65' : ''}`}>
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0 flex-1">
                  <div className="mb-2 flex flex-wrap items-center gap-2">
                    <span className="rounded-sm bg-primary/10 px-2 py-1 font-mono text-xs font-black text-primary">{item.course_code}</span>
                    <span className={`rounded-sm px-2 py-1 text-[10px] font-bold uppercase tracking-wide ${item.verification_status === 'confirmed' ? 'bg-emerald-500/10 text-emerald-500' : 'bg-amber-500/10 text-amber-500'}`}>{item.verification_status}</span>
                    {item.source === 'department' && <span className="rounded-sm bg-secondary-container px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-on-secondary-container">Department Plug</span>}
                    {item.source === 'department' && item.attendance_status && <span className="rounded-sm bg-primary/10 px-2 py-1 text-[10px] font-bold uppercase text-primary">{item.attendance_status.replaceAll('_', ' ')}</span>}
                    {item.status !== 'scheduled' && <span className="rounded-sm bg-error/10 px-2 py-1 text-[10px] font-bold uppercase text-error">{item.status}</span>}
                    {item.attendance_required && <span className="inline-flex items-center gap-1 rounded-sm bg-primary/10 px-2 py-1 text-[10px] font-bold text-primary"><Users size={11}/> Attendance required</span>}
                  </div>
                  <h2 className="text-lg font-black">{item.title}</h2>
                  <div className="mt-3 grid gap-2 text-sm text-on-surface-variant sm:grid-cols-2">
                    <p className="flex items-start gap-2"><CalendarDays size={15} className="mt-0.5 shrink-0 text-primary"/>{displayDate(item.starts_at)}{item.ends_at ? ` – ${new Date(item.ends_at).toLocaleTimeString('en-NG',{hour:'numeric',minute:'2-digit'})}` : ''}</p>
                    {item.venue && <p className="flex items-start gap-2"><MapPin size={15} className="mt-0.5 shrink-0 text-primary"/>{item.venue}</p>}
                    {item.lecturer && <p className="flex items-start gap-2"><BookOpen size={15} className="mt-0.5 shrink-0 text-primary"/>{item.lecturer}</p>}
                    {(item.department || item.programme || item.level) && <p className="flex items-start gap-2"><Users size={15} className="mt-0.5 shrink-0 text-primary"/>{[item.department,item.programme,item.level].filter(Boolean).join(' · ')}</p>}
                  </div>
                  {item.attendance_required && item.attendance_notes && <p className="mt-3 rounded-md border border-primary/20 bg-primary/5 p-3 text-xs leading-5"><strong>Attendance:</strong> {item.attendance_notes}</p>}
                  <div className="mt-4 flex flex-wrap gap-2">
                    {item.attendance_url && <a className="btn-secondary text-xs" href={item.attendance_url} target="_blank" rel="noreferrer"><ExternalLink size={13}/> Attendance form</a>}
                    {item.class_url && <a className="btn-secondary text-xs" href={item.class_url} target="_blank" rel="noreferrer"><ExternalLink size={13}/> Join class</a>}
                    {item.drive_url && <a className="btn-secondary text-xs" href={item.drive_url} target="_blank" rel="noreferrer"><ExternalLink size={13}/> Open Drive</a>}
                    {item.materials_url && <a className="btn-secondary text-xs" href={item.materials_url} target="_blank" rel="noreferrer"><FileText size={13}/> Materials</a>}
                  </div>
                </div>
                {item.source === 'department' ? <Link to="/department" className="btn-secondary shrink-0 text-xs">Open department attendance</Link> : isAdmin && <button type="button" className="btn-secondary shrink-0 text-xs" onClick={() => openEdit(item)}><Pencil size={13}/> Edit</button>}
              </div>
            </article>
          ))}
        </div>
      }

      {showEditor && isAdmin && (
        <div className="fixed inset-0 z-[100] flex items-end justify-center bg-black/65 p-0 backdrop-blur-sm sm:items-center sm:p-4" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setShowEditor(false) }}>
          <section role="dialog" aria-modal="true" aria-labelledby="timetable-editor-title" className="max-h-[92dvh] w-full max-w-3xl overflow-y-auto rounded-t-2xl border border-outline-variant bg-surface p-4 shadow-2xl sm:rounded-xl sm:p-6">
            <div className="mb-5 flex items-start justify-between gap-3">
              <div><p className="section-label">Admin · {form.id ? 'Edit entry' : 'New entry'}</p><h2 id="timetable-editor-title" className="text-xl font-black">{form.id ? 'Update class details' : 'Add a class to the timetable'}</h2><p className="mt-1 text-xs text-on-surface-variant">Only confirmed announcements should be marked confirmed. Unclear details stay provisional.</p></div>
              <button type="button" className="icon-button" onClick={() => setShowEditor(false)} aria-label="Close editor"><X size={18}/></button>
            </div>
            <form onSubmit={save} className="space-y-4">

              {singleUpdateSuggestion && batchForms.length <= 1 && !form.id && (
                <aside className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-3">
                  <p className="text-sm font-bold">Possible time change detected</p>
                  <p className="mt-1 text-xs text-on-surface-variant">{singleUpdateSuggestion.course_code} already has a class on this date at {new Date(singleUpdateSuggestion.starts_at).toLocaleTimeString('en-NG',{hour:'numeric',minute:'2-digit'})}. The announcement proposes {form.starts_at ? new Date(form.starts_at).toLocaleTimeString('en-NG',{hour:'numeric',minute:'2-digit'}) : 'a different time'}.</p>
                  <button type="button" className="btn-secondary mt-2 text-xs" onClick={() => {
                    const old = singleUpdateSuggestion
                    setForm(current => ({ ...current, id: old.id, title: current.title || old.title, lecturer: current.lecturer || old.lecturer || '', venue: current.venue || old.venue || '', ends_at: current.ends_at || (old.ends_at ? localDateTime(old.ends_at) : ''), attendance_required: current.attendance_required || old.attendance_required, attendance_notes: current.attendance_notes || old.attendance_notes || '', attendance_url: current.attendance_url || old.attendance_url || '', class_url: current.class_url || old.class_url || '', drive_url: current.drive_url || old.drive_url || '', materials_url: current.materials_url || old.materials_url || '' }))
                    setSingleUpdateSuggestion(null)
                    toast.success('Linked to the existing class. Review the proposed details before saving.')
                  }}>Use existing class as update</button>
                </aside>
              )}
              {batchForms.length > 1 ? (
                <section className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-sm font-bold">Review batch · {batchForms.length} classes</p><p className="text-xs text-on-surface-variant">Each class has separate links and can be edited independently. All publish in one database transaction.</p></div><button type="button" className="btn-secondary text-xs" onClick={() => setBatchForms([])}>Switch to single class</button></div>

                  {updateSuggestions.length > 0 && <aside className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-3">
                    <p className="text-sm font-bold">Possible existing classes detected</p>
                    {updateSuggestions.map(({ index, existing }) => <div key={existing.id} className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span>{batchForms[index]?.course_code}: existing {new Date(existing.starts_at).toLocaleTimeString('en-NG',{hour:'numeric',minute:'2-digit'})} → proposed {batchForms[index]?.starts_at ? new Date(batchForms[index].starts_at).toLocaleTimeString('en-NG',{hour:'numeric',minute:'2-digit'}) : 'time not set'}</span>
                      <button type="button" className="btn-secondary text-xs" onClick={() => {
                        setBatchForms(current => current.map((item, i) => i === index ? { ...item, id: existing.id, title: item.title || existing.title, lecturer: item.lecturer || existing.lecturer || '', venue: item.venue || existing.venue || '', ends_at: item.ends_at || (existing.ends_at ? localDateTime(existing.ends_at) : ''), attendance_required: item.attendance_required || existing.attendance_required, attendance_notes: item.attendance_notes || existing.attendance_notes || '', attendance_url: item.attendance_url || existing.attendance_url || '', class_url: item.class_url || existing.class_url || '', drive_url: item.drive_url || existing.drive_url || '', materials_url: item.materials_url || existing.materials_url || '' } : item))
                        setUpdateSuggestions(current => current.filter(s => s.index !== index))
                        toast.success('Existing class linked. Review the proposed update before publishing.')
                      }}>Use as update</button>
                    </div>)}
                  </aside>}
                  {batchForms.map((item, index) => (
                    <article key={index} className="rounded-lg border border-outline-variant p-3 sm:p-4">
                      <div className="mb-3 flex items-center justify-between"><h3 className="font-bold">Class {index + 1} · {item.course_code || 'Course code needed'}</h3><span className="text-[10px] font-bold uppercase text-amber-500">Review required</span></div>
                      <div className="grid gap-3 sm:grid-cols-2">
                        <label className="text-xs font-semibold">Course code<input className="input mt-1" required value={item.course_code} onChange={e=>updateBatchField(index,'course_code',e.target.value.toUpperCase())}/></label>
                        <label className="text-xs font-semibold">Class title<input className="input mt-1" required value={item.title} onChange={e=>updateBatchField(index,'title',e.target.value)}/></label>
                        <label className="text-xs font-semibold">Lecturer<input className="input mt-1" value={item.lecturer||''} onChange={e=>updateBatchField(index,'lecturer',e.target.value)}/></label>
                        <label className="text-xs font-semibold">Venue<input className="input mt-1" value={item.venue||''} onChange={e=>updateBatchField(index,'venue',e.target.value)}/></label>
                        <label className="text-xs font-semibold">Starts<input className="input mt-1" type="datetime-local" required value={item.starts_at} onChange={e=>updateBatchField(index,'starts_at',e.target.value)}/></label>
                        <label className="text-xs font-semibold">Ends<input className="input mt-1" type="datetime-local" value={item.ends_at} onChange={e=>updateBatchField(index,'ends_at',e.target.value)}/></label>
                        <label className="text-xs font-semibold">Attendance form<input className="input mt-1" type="url" value={item.attendance_url||''} onChange={e=>updateBatchField(index,'attendance_url',e.target.value)} placeholder="https://forms.google.com/…"/></label>
                        <label className="text-xs font-semibold">Drive folder<input className="input mt-1" type="url" value={item.drive_url||''} onChange={e=>updateBatchField(index,'drive_url',e.target.value)} placeholder="https://drive.google.com/…"/></label>
                        <label className="text-xs font-semibold">Online class link<input className="input mt-1" type="url" value={item.class_url||''} onChange={e=>updateBatchField(index,'class_url',e.target.value)}/></label>
                        <label className="text-xs font-semibold">Other materials<input className="input mt-1" type="url" value={item.materials_url||''} onChange={e=>updateBatchField(index,'materials_url',e.target.value)}/></label>
                        <label className="text-xs font-semibold sm:col-span-2">Attendance instructions<textarea className="input mt-1 min-h-16" value={item.attendance_notes||''} onChange={e=>updateBatchField(index,'attendance_notes',e.target.value)}/></label>
                        <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={item.attendance_required} onChange={e=>updateBatchField(index,'attendance_required',e.target.checked)}/> Attendance required</label>
                        <label className="text-xs font-semibold">Confidence<select className="input mt-1" value={item.verification_status} onChange={e=>updateBatchField(index,'verification_status',e.target.value as VerificationStatus)}><option value="provisional">Provisional</option><option value="confirmed">Confirmed</option></select></label>
                        <label className="text-xs font-semibold">Status<select className="input mt-1" value={item.status} onChange={e=>updateBatchField(index,'status',e.target.value as SessionStatus)}><option value="scheduled">Scheduled</option><option value="cancelled">Cancelled</option><option value="completed">Completed</option></select></label>
                      </div>
                    </article>
                  ))}
                  {batchWarnings.length > 0 && <div className="rounded-md border border-amber-500/30 bg-amber-500/5 p-3"><p className="text-xs font-bold text-amber-500">Batch review notes</p><ul className="mt-1 list-disc space-y-1 pl-4 text-xs text-on-surface-variant">{batchWarnings.map((warning,index)=><li key={index}>{warning}</li>)}</ul></div>}
                </section>
              ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-xs font-semibold">Course code<input className="input mt-1" required maxLength={24} value={form.course_code} onChange={e=>setField('course_code',e.target.value.toUpperCase())} placeholder="CSC 301"/></label>
                <label className="text-xs font-semibold">Class title<input className="input mt-1" required maxLength={140} value={form.title} onChange={e=>setField('title',e.target.value)} placeholder="Data Structures"/></label>
                <label className="text-xs font-semibold">Lecturer<input className="input mt-1" maxLength={140} value={form.lecturer||''} onChange={e=>setField('lecturer',e.target.value)} placeholder="Lecturer name"/></label>
                <label className="text-xs font-semibold">Venue<input className="input mt-1" maxLength={180} value={form.venue||''} onChange={e=>setField('venue',e.target.value)} placeholder="LT1, Faculty of Science"/></label>
                <label className="text-xs font-semibold">Faculty<select className="input mt-1" value={form.department||''} onChange={e=>{setField('department',e.target.value);setField('programme','')}}><option value="">Select faculty</option>{facultyOptions.map(faculty=><option key={faculty} value={faculty}>{faculty}</option>)}{form.department&&!facultyOptions.includes(form.department)&&<option value={form.department}>Existing: {form.department}</option>}</select></label>
                <label className="text-xs font-semibold">Department / Programme<select className="input mt-1" value={form.programme||''} onChange={e=>setField('programme',e.target.value)}><option value="">Select department / programme</option>{programmeOptions.map(programme=><option key={programme} value={programme}>{programme}</option>)}{form.programme&&!programmeOptions.includes(form.programme)&&<option value={form.programme}>Existing: {form.programme}</option>}</select></label>
                <label className="text-xs font-semibold">Level<input className="input mt-1" maxLength={24} value={form.level||''} onChange={e=>setField('level',e.target.value)} placeholder="300 level"/></label>
                <label className="text-xs font-semibold">Starts<input className="input mt-1" type="datetime-local" required value={form.starts_at} onChange={e=>setField('starts_at',e.target.value)}/></label>
                <label className="text-xs font-semibold">Ends (optional)<input className="input mt-1" type="datetime-local" value={form.ends_at} onChange={e=>setField('ends_at',e.target.value)}/></label>
                <label className="text-xs font-semibold">Publication status<select className="input mt-1" value={form.status} onChange={e=>setField('status',e.target.value as SessionStatus)}><option value="scheduled">Scheduled</option><option value="cancelled">Cancelled</option><option value="completed">Completed</option></select></label>
                <label className="text-xs font-semibold">Information confidence<select className="input mt-1" value={form.verification_status} onChange={e=>setField('verification_status',e.target.value as VerificationStatus)}><option value="provisional">Provisional · unconfirmed</option><option value="confirmed">Confirmed</option></select></label>
              </div>
              )}
              {batchForms.length <= 1 && <>
              <label className="flex items-start gap-3 rounded-md border border-outline-variant p-3 text-sm"><input type="checkbox" className="mt-1 accent-primary" checked={form.attendance_required} onChange={e=>setField('attendance_required',e.target.checked)}/><span><strong>Attendance is required</strong><span className="mt-0.5 block text-xs text-on-surface-variant">Show a clear attendance warning on the student timetable.</span></span></label>
              <label className="block text-xs font-semibold">Attendance instructions<textarea className="input mt-1 min-h-20" maxLength={1000} value={form.attendance_notes||''} onChange={e=>setField('attendance_notes',e.target.value)} placeholder="Bring your student ID; sign the attendance sheet at the door…"/></label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-xs font-semibold">Attendance form link<input className="input mt-1" type="url" value={form.attendance_url||''} onChange={e=>setField('attendance_url',e.target.value)} placeholder="https://forms.google.com/…"/></label>
                <label className="text-xs font-semibold">Online class link<input className="input mt-1" type="url" value={form.class_url||''} onChange={e=>setField('class_url',e.target.value)} placeholder="https://meet.google.com/…"/></label>
                <label className="text-xs font-semibold">Google Drive link<input className="input mt-1" type="url" value={form.drive_url||''} onChange={e=>setField('drive_url',e.target.value)} placeholder="https://drive.google.com/…"/></label>
                <label className="text-xs font-semibold sm:col-span-2">Other materials link<input className="input mt-1" type="url" value={form.materials_url||''} onChange={e=>setField('materials_url',e.target.value)} placeholder="Slides, reading list, class resources…"/></label>
              </div>
              </>}
              <div className="border-t border-outline-variant pt-4">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-bold">Original announcement (private)</p><button type="button" className="btn-secondary text-xs" onClick={parseSourceAnnouncement} disabled={!sourceMessage.trim()}>Scan message & fill fields</button></div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="text-xs font-semibold">Group/source name<input className="input mt-1" maxLength={120} value={sourceGroup} onChange={e=>setSourceGroup(e.target.value)} placeholder="CSC 300L class GC"/></label>
                  <label className="text-xs font-semibold sm:col-span-2">Paste the group-chat message<textarea className="input mt-1 min-h-28" maxLength={12000} value={sourceMessage} onChange={e=>{setSourceMessage(e.target.value);setParseWarnings([]);setBatchForms([]);setBatchWarnings([]);setParseSummary([]);setUpdateSuggestions([]);setSingleUpdateSuggestion(null)}} placeholder="Paste or forward the class announcement here. Extracted details are shown for review before anything is saved."/></label>
                </div>
                {parseSummary.length > 0 && <div className="mt-3 rounded-md border border-primary/30 bg-primary/5 p-3"><p className="text-xs font-bold text-primary">Draft confirmation</p><ul className="mt-1 list-disc space-y-1 pl-4 text-sm">{parseSummary.map((summary,index)=><li key={index}>{summary}</li>)}</ul><p className="mt-2 text-[11px] text-on-surface-variant">This is a draft only. Review the fields above and approve the save yourself.</p></div>}
                {parseWarnings.length > 0 && <div className="mt-3 rounded-md border border-amber-500/30 bg-amber-500/5 p-3"><p className="text-xs font-bold text-amber-500">Needs a quick human check</p><ul className="mt-1 list-disc space-y-1 pl-4 text-xs text-on-surface-variant">{parseWarnings.map((warning,index)=><li key={index}>{warning}</li>)}</ul></div>}
                <p className="mt-2 text-[11px] leading-4 text-on-surface-variant">Paste an announcement to get a plain-language class summary and editable fields. Possible time changes are matched to an existing class by course and date; choose whether to update it. Nothing is published until you approve.</p>
              </div>
              <div className="flex flex-col-reverse gap-2 border-t border-outline-variant pt-4 sm:flex-row sm:items-center sm:justify-between">
                <button type="button" className="btn-secondary text-xs" onClick={()=>void copyWorkflowPayload()}><Copy size={14}/> Copy workflow JSON</button>
                <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                  <button type="button" className="btn-secondary" onClick={()=>setShowEditor(false)}>Cancel</button>
                  <button type="submit" className="btn-primary" disabled={saving}>{saving ? 'Publishing…' : <><CheckCircle2 size={15}/> {batchForms.length > 1 ? `Publish all ${batchForms.length} classes` : 'Publish timetable update'}</>}</button>
                </div>
              </div>
            </form>
          </section>
        </div>
      )}
    </main>
  )
}

import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { BookOpen, CalendarDays, CheckCircle2, CircleOff, ExternalLink, FileText, GraduationCap, LockKeyhole, Megaphone, RefreshCw, ShieldCheck, Unplug } from 'lucide-react'
import toast from 'react-hot-toast'
import { useAuth } from '@/contexts/AuthContext'
import DepartmentAdminPanel from '@/components/department/DepartmentAdminPanel'
import { supabase } from '@/lib/supabase'
import {
  changeDepartmentPassword,
  clearDepartmentToken,
  createAttendanceChallenge,
  departmentCampusPlugSignIn,
  departmentFeed,
  departmentMe,
  departmentResources,
  departmentSessions,
  departmentCheckIn,
  linkDepartmentIdentity,
  setDepartmentIntegration,
  type DepartmentPost,
  type DepartmentSession,
  type DepartmentStudent,
} from '@/lib/departmentApi'

type Resource = { id:string; title:string; url:string; kind:string; created_at:string }

export default function DepartmentWorkspace() {
  const { session } = useAuth()
  const [loading,setLoading]=useState(true)
  const [busy,setBusy]=useState(false)
  const [student,setStudent]=useState<DepartmentStudent|null>(null)
  const [sessions,setSessions]=useState<DepartmentSession[]>([])
  const [posts,setPosts]=useState<DepartmentPost[]>([])
  const [resources,setResources]=useState<Resource[]>([])
  const [linkRequired,setLinkRequired]=useState(false)
  const [disabled,setDisabled]=useState(false)
  const [error,setError]=useState('')
  const [matric,setMatric]=useState('')
  const [departmentPassword,setDepartmentPassword]=useState('')
  const [mustChange,setMustChange]=useState(false)
  const [currentPassword,setCurrentPassword]=useState('')
  const [newPassword,setNewPassword]=useState('')
  const accessToken=session?.access_token||''

  const loadData=useCallback(async()=>{
    const [me,classes,feed,library]=await Promise.all([departmentMe(),departmentSessions(),departmentFeed(),departmentResources()])
    setStudent(me.student);setSessions(classes.sessions);setPosts(feed.posts);setResources(library.resources)
  },[])

  const connect=useCallback(async(silent=false)=>{
    if(!accessToken){setError('Your Campus Plug session has expired. Sign in again.');setLoading(false);return}
    if(!silent)setLoading(true);setError('');setLinkRequired(false);setDisabled(false)
    try{
      const auth=await departmentCampusPlugSignIn(accessToken)
      setMustChange(auth.must_change_password)
      if(!auth.must_change_password)await loadData()
      else setStudent((await departmentMe()).student)
    }catch(e){
      const message=e instanceof Error?e.message:'Unable to connect department services'
      if(message.includes('No active department link'))setLinkRequired(true)
      else if(message.includes('turned off'))setDisabled(true)
      else setError(message)
    }finally{if(!silent)setLoading(false)}
  },[accessToken,loadData])

  useEffect(()=>{void connect()},[connect])
  useEffect(()=>{
    if(!accessToken)return
    const timer=window.setInterval(()=>{void connect(true)},45*60*1000)
    return()=>window.clearInterval(timer)
  },[accessToken,connect])

  const submitLink=async()=>{
    if(!accessToken)return
    setBusy(true);setError('')
    try{
      const result=await linkDepartmentIdentity(accessToken,matric,departmentPassword)
      setLinkRequired(false);setMustChange(result.must_change_password);setDepartmentPassword('')
      setStudent((await departmentMe()).student)
      if(!result.must_change_password)await loadData()
      toast.success('Your department account is now connected to Campus Plug.')
    }catch(e){setError(e instanceof Error?e.message:'Unable to link department account')}
    finally{setBusy(false)}
  }

  const reactivate=async()=>{
    setBusy(true);setError('')
    try{await setDepartmentIntegration(accessToken,true);await connect();toast.success('Department services reconnected.')}
    catch(e){setError(e instanceof Error?e.message:'Unable to reconnect department services')}
    finally{setBusy(false)}
  }

  const optOut=async()=>{
    if(!window.confirm('Turn off Department Plug inside Campus Plug? Your Campus Plug account stays active. Your separate department login will still work.'))return
    setBusy(true)
    try{await setDepartmentIntegration(accessToken,false);clearDepartmentToken();setStudent(null);setSessions([]);setPosts([]);setResources([]);setDisabled(true);toast.success('Department Plug disconnected. Campus Plug remains active.')}
    catch(e){toast.error(e instanceof Error?e.message:'Could not disconnect department services')}
    finally{setBusy(false)}
  }

  const updatePassword=async()=>{
    setBusy(true);setError('')
    try{await changeDepartmentPassword(currentPassword,newPassword);setMustChange(false);setCurrentPassword('');setNewPassword('');await loadData();toast.success('Department password updated.')}
    catch(e){setError(e instanceof Error?e.message:'Unable to update department password')}
    finally{setBusy(false)}
  }

  const checkIn=async(id:string)=>{
    setBusy(true)
    try{const challenge=await createAttendanceChallenge(id);await departmentCheckIn(id,challenge.challenge_id,challenge.nonce);await loadData();toast.success('Attendance recorded.')}
    catch(e){toast.error(e instanceof Error?e.message:'Unable to record attendance')}
    finally{setBusy(false)}
  }

  if(loading)return <main className="page-shell"><div className="surface p-8 text-center"><RefreshCw className="mx-auto mb-3 animate-spin text-primary"/><p className="text-sm text-on-surface-variant">Connecting your department workspace…</p></div></main>

  if(disabled)return <main className="page-shell space-y-5"><header><p className="section-label">Campus Plug · optional module</p><h1 className="page-title">Department Plug</h1><p className="page-subtitle">Your Campus Plug account is still active. Department services are currently switched off.</p></header><section className="surface max-w-2xl p-6"><CircleOff className="mb-3 text-on-surface-variant"/><h2 className="text-lg font-black">Department integration is off</h2><p className="mt-2 text-sm text-on-surface-variant">You can reconnect at any time. Turning this off does not delete your department account or your normal Campus Plug account.</p><button className="btn-primary mt-4" disabled={busy} onClick={reactivate}>Reconnect department services</button><p className="mt-4 text-xs text-on-surface-variant">Prefer separate credentials? <Link className="font-bold text-primary underline" to="/department-login">Use department login</Link>.</p></section></main>

  if(linkRequired)return <main className="page-shell space-y-5"><header><p className="section-label">One account, two campus layers</p><h1 className="page-title flex items-center gap-3"><GraduationCap className="text-primary"/> Connect Department Plug</h1><p className="page-subtitle">Link your existing department account once. After that, your normal Campus Plug sign-in opens both spaces.</p></header><section className="surface max-w-2xl p-5 sm:p-7"><div className="mb-5 flex items-start gap-3 rounded-lg border border-primary/20 bg-primary/5 p-4"><ShieldCheck className="mt-0.5 shrink-0 text-primary"/><p className="text-sm text-on-surface-variant">For safety, prove ownership of both accounts once using your matric number and current department password. We never ask for or store your Campus Plug password here.</p></div><div className="space-y-4"><label className="block text-sm font-bold">Matric number<input className="input mt-2" autoComplete="username" value={matric} onChange={e=>setMatric(e.target.value.toUpperCase())} placeholder="e.g. 220000000" required/></label><label className="block text-sm font-bold">Current department password<input className="input mt-2" type="password" autoComplete="current-password" value={departmentPassword} onChange={e=>setDepartmentPassword(e.target.value)} required/></label>{error&&<p role="alert" className="text-sm text-error">{error}</p>}<button className="btn-primary w-full" disabled={busy||!matric.trim()||!departmentPassword} onClick={submitLink}>{busy?'Connecting…':'Link my department account'}</button></div><p className="mt-5 text-xs text-on-surface-variant">Not ready? You can keep using Campus Plug without Department Plug. <Link to="/" className="font-bold text-primary underline">Back to Campus Plug</Link>. Or use <Link to="/department-login" className="font-bold text-primary underline">separate department credentials</Link>.</p></section></main>

  if(mustChange)return <main className="page-shell"><section className="surface mx-auto max-w-xl p-6"><LockKeyhole className="mb-3 text-primary"/><h1 className="text-2xl font-black">Update your department password</h1><p className="my-2 text-sm text-on-surface-variant">Your imported department password is temporary. Change it before using attendance, updates and resources.</p><div className="space-y-3"><input className="input" type="password" autoComplete="current-password" placeholder="Current department password" value={currentPassword} onChange={e=>setCurrentPassword(e.target.value)}/><input className="input" type="password" minLength={12} autoComplete="new-password" placeholder="New password (12+ characters)" value={newPassword} onChange={e=>setNewPassword(e.target.value)}/>{error&&<p className="text-sm text-error">{error}</p>}<button className="btn-primary w-full" disabled={busy||newPassword.length<12||!currentPassword} onClick={updatePassword}>Update password</button></div></section></main>

  if(error&&!student)return <main className="page-shell"><section className="surface max-w-xl p-6"><h1 className="text-xl font-black">Department services unavailable</h1><p className="my-3 text-sm text-on-surface-variant">{error}</p><button className="btn-secondary" onClick={()=>void connect()}>Try again</button></section></main>

  return <main className="page-shell space-y-6">
    <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between"><div><p className="section-label">Your campus, connected</p><h1 className="page-title flex items-center gap-3"><GraduationCap className="text-primary"/> {student?.department === 'Building Department' ? 'Building' : student?.department || 'Department Plug'}</h1><p className="page-subtitle">{student?.full_name} · {student?.matric_number} · {student?.role.replaceAll('_',' ')}</p></div><div className="flex flex-wrap gap-2"><Link className="btn-secondary" to="/timetable"><CalendarDays size={15}/> Campus timetable</Link><button className="btn-secondary" onClick={()=>void connect()}><RefreshCw size={15}/> Refresh</button><button className="btn-secondary" disabled={busy} onClick={optOut}><Unplug size={15}/> Opt out</button></div></header>
    <div className="grid gap-4 sm:grid-cols-3"><div className="surface p-4"><CalendarDays className="mb-2 text-primary"/><p className="text-2xl font-black">{sessions.length}</p><p className="text-xs text-on-surface-variant">Class / attendance sessions</p></div><div className="surface p-4"><Megaphone className="mb-2 text-primary"/><p className="text-2xl font-black">{posts.length}</p><p className="text-xs text-on-surface-variant">Department updates</p></div><div className="surface p-4"><FileText className="mb-2 text-primary"/><p className="text-2xl font-black">{resources.length}</p><p className="text-xs text-on-surface-variant">Study resources</p></div></div>
    {['department_admin','course_rep','assistant_course_rep','class_governor'].includes(student?.role||'')&&<DepartmentAdminPanel isAdmin={student?.role==='department_admin'} sessions={sessions} onSessionsChanged={async()=>{await loadData()}}/>}
    <section className="surface p-5"><div className="mb-4 flex items-center gap-2"><CalendarDays className="text-primary"/><h2 className="text-lg font-black">Your department classes</h2></div>{sessions.length===0?<p className="text-sm text-on-surface-variant">No department sessions have been scheduled yet.</p>:<div className="space-y-3">{sessions.map(item=><article key={item.id} className="rounded-lg border border-outline-variant bg-surface-container p-4"><div className="flex flex-wrap items-center justify-between gap-2"><span className="rounded-sm bg-primary/10 px-2 py-1 font-mono text-xs font-black text-primary">{item.course_code}</span><span className="text-xs font-bold text-on-surface-variant">{item.attendance_status||item.status}</span></div><h3 className="mt-2 font-bold">{item.title}</h3><p className="mt-1 text-sm text-on-surface-variant">{new Date(item.starts_at).toLocaleString()} · {item.venue||'Venue TBA'}</p>{item.attendance_status!=='present'&&item.status==='scheduled'&&<button className="btn-primary mt-3" disabled={busy} onClick={()=>void checkIn(item.id)}>Check in</button>}</article>)}</div>}</section>
    <div className="grid gap-4 lg:grid-cols-2"><section className="surface p-5"><div className="mb-4 flex items-center gap-2"><Megaphone className="text-primary"/><h2 className="text-lg font-black">Department updates</h2></div>{posts.length===0?<p className="text-sm text-on-surface-variant">No announcements yet.</p>:<div className="space-y-3">{posts.map(post=><article key={post.id} className="border-b border-outline-variant pb-3 last:border-0"><p className="text-xs font-bold uppercase text-primary">{post.kind.replaceAll('_',' ')}</p><h3 className="mt-1 font-bold">{post.title}</h3><p className="mt-1 whitespace-pre-wrap text-sm text-on-surface-variant">{post.body}</p><p className="mt-2 text-[11px] text-on-surface-variant">{post.author_name} · {new Date(post.created_at).toLocaleString()}</p></article>)}</div>}</section>
    <section className="surface p-5"><div className="mb-4 flex items-center gap-2"><BookOpen className="text-primary"/><h2 className="text-lg font-black">Study resources</h2></div>{resources.length===0?<p className="text-sm text-on-surface-variant">No shared resources yet.</p>:<div className="space-y-2">{resources.map(item=><a key={item.id} href={item.url} target="_blank" rel="noreferrer" className="flex items-center justify-between gap-3 rounded-lg border border-outline-variant p-3 text-sm hover:border-primary"><span className="min-w-0"><strong className="block truncate">{item.title}</strong><span className="text-xs text-on-surface-variant">{item.kind}</span></span><ExternalLink size={15} className="shrink-0 text-primary"/></a>)}</div>}</section></div>
    <section className="flex flex-col gap-2 rounded-lg border border-outline-variant bg-surface-container p-4 sm:flex-row sm:items-center sm:justify-between"><p className="text-xs text-on-surface-variant"><CheckCircle2 className="mr-1 inline text-primary" size={14}/> Connected using your Campus Plug identity. You can opt out at any time.</p><Link to="/department-login" className="text-xs font-bold text-primary underline">Use separate department login instead</Link></section>
  </main>
}

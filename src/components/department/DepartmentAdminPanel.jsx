import {useEffect,useState} from 'react'
import {createDepartmentPost,createDepartmentResource,createDepartmentSession,departmentReports,importDepartmentStudent,reviewDepartmentReport,bulkImportDepartmentStudents,adminDepartmentRequests,reviewDepartmentRequest,exportDepartmentAttendance,setDepartmentStudentRole,cancelDepartmentSession} from '@/lib/departmentApi'
import toast from 'react-hot-toast'

const input='input w-full'
const panel='rounded-xl border border-outline-variant bg-surface-container p-4 space-y-3'
const assignableRoles=[['student','Student'],['course_rep','Course representative'],['assistant_course_rep','Assistant course representative'],['class_governor','Class governor']]

function parseCsv(source){
 const text=source.replace(/^\uFEFF/,'')
 const rows=[];let row=[],field='',quoted=false
 for(let i=0;i<text.length;i++){
  const char=text[i]
  if(quoted){if(char==='"'&&text[i+1]==='"'){field+='"';i++}else if(char==='"')quoted=false;else field+=char}
  else if(char==='"'&&field.length===0)quoted=true
  else if(char===','){row.push(field.trim());field=''}
  else if(char==='\n'){row.push(field.trim());if(row.some(value=>value!==''))rows.push(row);row=[];field=''}
  else if(char!=='\r')field+=char
 }
 if(quoted)throw new Error('The CSV contains an unclosed quotation mark.')
 row.push(field.trim());if(row.some(value=>value!==''))rows.push(row)
 if(rows.length<2)throw new Error('The CSV needs a header and at least one student row.')
 const headers=rows.shift().map(value=>value.trim().toLowerCase())
 for(const required of ['matric_number','full_name','surname'])if(!headers.includes(required))throw new Error('Missing required CSV column: '+required)
 const records=rows.map((values,index)=>{
  const record=Object.fromEntries(headers.map((header,i)=>[header,values[i]||'']))
  if(!record.matric_number||!record.full_name||!record.surname)throw new Error('Row '+(index+2)+' is missing matric_number, full_name or surname.')
  return {matric_number:record.matric_number,full_name:record.full_name,surname:record.surname,email:record.email||undefined,programme:record.programme||undefined,level:record.level||undefined}
 })
 if(records.length>100)throw new Error('Import up to 100 students per CSV file.')
 return records
}

export default function DepartmentAdminPanel({isAdmin=false,sessions=[],onSessionsChanged}){
 const[course,setCourse]=useState(''),[classTitle,setClassTitle]=useState(''),[start,setStart]=useState(''),[end,setEnd]=useState(''),[venue,setVenue]=useState('')
 const[kind,setKind]=useState('news'),[postTitle,setPostTitle]=useState(''),[body,setBody]=useState(''),[category,setCategory]=useState('')
 const[matric,setMatric]=useState(''),[name,setName]=useState(''),[surname,setSurname]=useState(''),[email,setEmail]=useState(''),[programme,setProgramme]=useState(''),[level,setLevel]=useState('')
 const[resourceTitle,setResourceTitle]=useState(''),[resourceUrl,setResourceUrl]=useState(''),[resourceKind,setResourceKind]=useState('drive')
 const[reports,setReports]=useState([]),[requests,setRequests]=useState([]),[requestResponses,setRequestResponses]=useState({}),[busy,setBusy]=useState(false)
 const[bulkStudents,setBulkStudents]=useState([]),[bulkFileName,setBulkFileName]=useState('')
 const[roleMatric,setRoleMatric]=useState(''),[roleValue,setRoleValue]=useState('course_rep')
 async function loadReports(){
  try{const [r,q]=await Promise.all([departmentReports(),adminDepartmentRequests()]);setReports(r.reports);setRequests(q.requests)}
  catch(e){toast.error(e.message)}
 }
 useEffect(()=>{if(isAdmin)loadReports()},[isAdmin])
 async function submit(action){
  setBusy(true)
  try{await action();toast.success('Saved');if(isAdmin)await loadReports();await onSessionsChanged?.()}
  catch(e){toast.error(e.message)}
  finally{setBusy(false)}
 }
 async function loadCsv(file){
  if(!file)return
  try{const parsed=parseCsv(await file.text());setBulkStudents(parsed);setBulkFileName(file.name);toast.success(parsed.length+' student records ready for review')}
  catch(e){setBulkStudents([]);setBulkFileName('');toast.error(e.message)}
 }
 async function importCsv(){
  if(!bulkStudents.length)return
  await submit(async()=>{
   const result=await bulkImportDepartmentStudents(bulkStudents)
   toast.success(result.created+' accounts created · '+result.skipped_existing+' existing matric numbers skipped')
   setBulkStudents([]);setBulkFileName('')
  })
 }
 async function exportAttendance(session){
  setBusy(true)
  try{
   const content=await exportDepartmentAttendance(session.id)
   const blob=new Blob([content],{type:'text/plain;charset=utf-8'})
   const url=URL.createObjectURL(blob);const link=document.createElement('a')
   link.href=url
   link.download='attendance-'+session.course_code.toLowerCase().replace(/[^a-z0-9]+/g,'-')+'-'+new Date(session.starts_at).toISOString().slice(0,10)+'.txt'
   document.body.appendChild(link);link.click();link.remove();URL.revokeObjectURL(url)
  }catch(e){toast.error(e.message)}
  finally{setBusy(false)}
 }
 return <section className="space-y-4">
  <div><p className="text-xs font-bold uppercase tracking-widest text-primary">Department controls</p><h2 className="text-2xl font-black">{isAdmin?'Department administration':'Course representative tools'}</h2><p className="mt-1 text-sm text-on-surface-variant">Actions are checked against your department role on the server.</p></div>
  <div className="grid gap-4 lg:grid-cols-2">
   <form className={panel} onSubmit={e=>{
    e.preventDefault()
    if(new Date(end)<=new Date(start)){toast.error('Class end time must be after its start time');return}
    submit(()=>createDepartmentSession({course_code:course.trim().toUpperCase(),title:classTitle.trim(),starts_at:new Date(start).toISOString(),ends_at:new Date(end).toISOString(),venue:venue.trim()||undefined}))
   }}>
    <h3 className="font-black">Schedule a class</h3>
    <input className={input} placeholder="Course code" value={course} onChange={e=>setCourse(e.target.value)} maxLength={24} required/>
    <input className={input} placeholder="Class title" value={classTitle} onChange={e=>setClassTitle(e.target.value)} maxLength={160} required/>
    <label className="block text-xs text-on-surface-variant">Starts<input className={input} type="datetime-local" value={start} onChange={e=>setStart(e.target.value)} required/></label>
    <label className="block text-xs text-on-surface-variant">Ends<input className={input} type="datetime-local" value={end} onChange={e=>setEnd(e.target.value)} required/></label>
    <input className={input} placeholder="Venue (optional)" value={venue} onChange={e=>setVenue(e.target.value)} maxLength={160}/>
    <button disabled={busy} className="btn-primary w-full">Schedule class</button>
   </form>
   <form className={panel} onSubmit={e=>{e.preventDefault();submit(()=>createDepartmentPost({kind,title:postTitle.trim(),body:body.trim(),category:category.trim()||undefined}))}}>
    <h3 className="font-black">Publish department update</h3>
    <select className={input} value={kind} onChange={e=>setKind(e.target.value)}><option value="news">Department news</option><option value="assignment">Assignment</option><option value="test_topic">Likely test topic</option><option value="alert">Alert / reminder</option><option value="resource">Resource notice</option></select>
    <input className={input} placeholder="Title" value={postTitle} onChange={e=>setPostTitle(e.target.value)} maxLength={160} required/>
    <input className={input} placeholder="Category (Physical / Online / Deadline…)" value={category} onChange={e=>setCategory(e.target.value)} maxLength={80}/>
    <textarea className={input} rows="4" placeholder="Details, date, venue or meeting link" value={body} onChange={e=>setBody(e.target.value)} maxLength={8000} required/>
    <button disabled={busy} className="btn-primary w-full">Publish update</button>
   </form>
   {isAdmin&&<>
    <form className={panel} onSubmit={e=>{
     e.preventDefault()
     submit(async()=>{
      await importDepartmentStudent({matric_number:matric.trim(),full_name:name.trim(),surname,email:email.trim()||undefined,programme:programme.trim()||undefined,level:level.trim()||undefined})
      setMatric('');setName('');setSurname('');setEmail('');setProgramme('');setLevel('')
     })
    }}>
     <h3 className="font-black">Add one student</h3>
     <p className="text-xs text-on-surface-variant">Create an account in your department. Existing accounts are never overwritten. Student directories and personal records are not exposed in this admin workspace.</p>
     <input className={input} placeholder="Matric number" value={matric} onChange={e=>setMatric(e.target.value)} minLength={5} maxLength={32} required/>
     <input className={input} placeholder="Full name" value={name} onChange={e=>setName(e.target.value)} minLength={2} maxLength={160} required/>
     <input className={input} placeholder="Surname (temporary password)" value={surname} onChange={e=>setSurname(e.target.value)} minLength={2} maxLength={80} required/>
     <input className={input} type="email" placeholder="Email (optional)" value={email} onChange={e=>setEmail(e.target.value)}/>
     <input className={input} placeholder="Programme (optional)" value={programme} onChange={e=>setProgramme(e.target.value)} maxLength={120}/>
     <input className={input} placeholder="Level (optional)" value={level} onChange={e=>setLevel(e.target.value)} maxLength={32}/>
     <button disabled={busy} className="btn-primary w-full">Create student account</button>
    </form>
    <div className={panel}>
     <h3 className="font-black">Import students from CSV</h3>
     <p className="text-xs text-on-surface-variant">Required columns: matric_number, full_name, surname. Optional: email, programme, level. Up to 100 records per file. Existing matric numbers are skipped; student identity details are never returned by the import API.</p>
     <a className="text-sm font-bold text-primary underline" href="data:text/csv;charset=utf-8,matric_number%2Cfull_name%2Csurname%2Cemail%2Cprogramme%2Clevel%0A" download="campus-plug-student-import-template.csv">Download CSV template</a>
     <input className={input} type="file" accept=".csv,text/csv" disabled={busy} onChange={e=>loadCsv(e.target.files?.[0])}/>
     {bulkFileName&&<p className="text-xs text-on-surface-variant">{bulkFileName} · {bulkStudents.length} records parsed and ready</p>}
     {bulkStudents.length>0&&<button type="button" disabled={busy} onClick={importCsv} className="btn-primary w-full">Import {bulkStudents.length} students</button>}
    </div>
    <form className={panel} onSubmit={e=>{
     e.preventDefault()
     submit(async()=>{await setDepartmentStudentRole(roleMatric.trim(),roleValue);setRoleMatric('')})
    }}>
     <h3 className="font-black">Assign a departmental role</h3>
     <p className="text-xs text-on-surface-variant">Enter the student's matric number and assign a role. This does not open a student directory or reveal profile details. Changing a role immediately revokes the student's existing sessions.</p>
     <input className={input} placeholder="Student matric number" value={roleMatric} onChange={e=>setRoleMatric(e.target.value)} minLength={5} maxLength={32} required/>
     <select className={input} value={roleValue} onChange={e=>setRoleValue(e.target.value)}>{assignableRoles.map(([value,label])=><option key={value} value={value}>{label}</option>)}</select>
     <button disabled={busy} className="btn-primary w-full">Update role</button>
    </form>
    <div className={panel}>
     <h3 className="font-black">Privacy boundary</h3>
     <p className="text-sm text-on-surface-variant">Administrators can create accounts, assign departmental roles, review requests and see attendance totals. This portal deliberately does not provide a student directory, profile viewer, matric-number list or individual attendance export to department administrators.</p>
    </div>
   </>}
   <form className={panel} onSubmit={e=>{e.preventDefault();submit(()=>createDepartmentResource({title:resourceTitle.trim(),url:resourceUrl.trim(),kind:resourceKind}))}}>
    <h3 className="font-black">Add study resource</h3>
    <input className={input} placeholder="Resource title" value={resourceTitle} onChange={e=>setResourceTitle(e.target.value)} maxLength={160} required/>
    <input className={input} type="url" placeholder="Drive / PDF / Slides URL (https)" value={resourceUrl} onChange={e=>setResourceUrl(e.target.value)} required/>
    <select className={input} value={resourceKind} onChange={e=>setResourceKind(e.target.value)}><option value="drive">Google Drive</option><option value="pdf">PDF</option><option value="slides">Slides</option><option value="document">Document</option><option value="video">Video</option><option value="other">Other</option></select>
    <button disabled={busy} className="btn-primary w-full">Add resource</button>
   </form>
  </div>
  <div className={panel}>
   <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="font-black">Attendance register</h3><p className="mt-1 text-xs text-on-surface-variant">{isAdmin?'Department administrators receive aggregate totals only.':'Authorised class officers can export the class register.'} Attendance check-ins are validated by the API.</p></div><button type="button" onClick={()=>onSessionsChanged?.()} className="btn-secondary">Refresh sessions</button></div>
   {sessions.length===0?<p className="text-sm text-on-surface-variant">No attendance sessions have been scheduled yet.</p>:<div className="space-y-2">{sessions.map(session=><article key={session.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-outline-variant pt-3"><div><p className="text-xs font-bold text-primary">{session.course_code} · {session.status}</p><p className="text-sm font-bold">{session.title}</p><p className="text-xs text-on-surface-variant">{new Date(session.starts_at).toLocaleString()} – {new Date(session.ends_at).toLocaleTimeString()}{session.venue ? ' · '+session.venue : ''}</p></div><div className="flex flex-wrap gap-2"><button type="button" disabled={busy} onClick={()=>exportAttendance(session)} className="btn-secondary">{isAdmin?'Export summary':'Export register'}</button>{session.status==='scheduled'&&<button type="button" disabled={busy} onClick={()=>submit(()=>cancelDepartmentSession(session.id))} className="btn-secondary text-error">Cancel</button>}</div></article>)}</div>}
  </div>
  {isAdmin&&<>
   <div className={panel}>
    <div className="flex items-center justify-between"><h3 className="font-black">Reports queue</h3><button type="button" onClick={loadReports} className="btn-secondary">Refresh</button></div>
    {reports.length===0?<p className="text-sm text-on-surface-variant">No reports yet.</p>:reports.map(r=><article key={r.id} className="border-t border-outline-variant pt-3"><div className="flex flex-wrap items-center justify-between gap-2"><div><p className="text-sm font-bold">{r.reason}</p><p className="text-xs text-on-surface-variant">{r.target_type} · {r.status} · {new Date(r.created_at).toLocaleString()}</p>{r.details&&<p className="mt-1 text-sm">{r.details}</p>}</div><div className="flex gap-2"><button type="button" disabled={busy} onClick={()=>submit(()=>reviewDepartmentReport(r.id,'resolved'))} className="btn-secondary">Resolve</button><button type="button" disabled={busy} onClick={()=>submit(()=>reviewDepartmentReport(r.id,'dismissed'))} className="btn-secondary">Dismiss</button></div></div></article>)}
   </div>
   <div className={panel}>
    <div className="flex items-center justify-between"><h3 className="font-black">Student request portal</h3><button type="button" onClick={loadReports} className="btn-secondary">Refresh</button></div>
    <p className="text-xs text-on-surface-variant">Request content and status only. Requester names, matric numbers, email addresses and student profiles are not returned to this queue.</p>
    {requests.length===0?<p className="text-sm text-on-surface-variant">No requests yet.</p>:requests.map(r=><article key={r.id} className="space-y-2 border-t border-outline-variant pt-3"><div><p className="text-xs font-bold uppercase text-primary">{r.category} · {r.status}</p><p className="font-bold">{r.subject}</p><p className="whitespace-pre-wrap text-sm">{r.description}</p><p className="text-xs text-on-surface-variant">{new Date(r.created_at).toLocaleString()}</p>{r.response&&<p className="text-sm text-on-surface-variant">Previous response: {r.response}</p>}</div><textarea className={input} rows="2" maxLength={4000} placeholder="Response to student (optional)" value={requestResponses[r.id]||''} onChange={e=>setRequestResponses(v=>({...v,[r.id]:e.target.value}))}/><div className="flex flex-wrap gap-2">{['reviewing','approved','rejected','closed'].map(status=><button type="button" key={status} disabled={busy} onClick={()=>submit(()=>reviewDepartmentRequest(r.id,status,requestResponses[r.id]||''))} className="btn-secondary capitalize">{status}</button>)}</div></article>)}
   </div>
  </>}
 </section>
}

import { useCallback, useEffect, useRef, useState } from 'react'
import { Bell, Check, Fingerprint, Monitor, Moon, Smartphone, Sparkles, Sun, Trash2, Volume2 } from 'lucide-react'
import { useTheme } from '@/contexts/ThemeContext'
import { useAuth } from '@/contexts/AuthContext'
import { supabase } from '@/lib/supabase'
import toast from 'react-hot-toast'
import CampusVerificationPanel from '@/components/settings/CampusVerificationPanel'
import SellerPayoutSettings from '@/components/wallet/SellerPayoutSettings'
import { passkeysAvailableOnThisOrigin } from '@/lib/passkeys'

const defaults={reducedMotion:false,compactMode:false,transactionAlerts:true,chatAlerts:true,classAlerts:true}

export default function Settings(){
 const {theme,setTheme}=useTheme()
 const {user,profile}=useAuth()
 const [prefs,setPrefs]=useState({...defaults,...(profile?.preferences??{})})
 const [saving,setSaving]=useState(false)
 const [saveAnnouncement,setSaveAnnouncement]=useState('')
 const prefsRef=useRef(prefs)
 const saveQueueRef=useRef(Promise.resolve())
 const pendingSavesRef=useRef(0)

 useEffect(()=>{const next={...defaults,...(profile?.preferences??{})};prefsRef.current=next;setPrefs(next)},[profile?.preferences])
 useEffect(()=>{document.documentElement.dataset.reducedMotion=prefs.reducedMotion?'true':'false';document.documentElement.dataset.compact=prefs.compactMode?'true':'false'},[prefs])

 const enqueuePreferenceSave=(operation,onError)=>{
   pendingSavesRef.current+=1
   setSaving(true)
   setSaveAnnouncement('Saving preferences')
   const task=saveQueueRef.current.then(async()=>{
     const {error}=await operation()
     if(error)throw error
     setSaveAnnouncement('Preferences saved')
     return true
   }).catch(error=>{
     onError?.(error)
     setSaveAnnouncement('Unable to save preferences')
     toast.error(error?.message||'Failed to save preferences')
     return false
   }).finally(()=>{
     pendingSavesRef.current=Math.max(0,pendingSavesRef.current-1)
     setSaving(pendingSavesRef.current>0)
   })
   saveQueueRef.current=task
   return task
 }
 const update=(key,value)=>{
   if(!user)return
   const previous=prefsRef.current
   const next={...previous,[key]:value}
   prefsRef.current=next
   setPrefs(next)
   return enqueuePreferenceSave(
     ()=>supabase.from('profiles').update({preferences:prefsRef.current}).eq('id',user.id),
     ()=>{
       const current=prefsRef.current
       if(current[key]===value){
         const rollback={...current,[key]:previous[key]}
         prefsRef.current=rollback
         setPrefs(rollback)
       }
     }
   )
 }
 const saveProfile=next=>{
   if(!user)return
   return enqueuePreferenceSave(()=>supabase.from('profiles').update({theme_mode:next}).eq('id',user.id))
 }

 return <div className="page-shell max-w-3xl space-y-6" aria-busy={saving}>
   <header className="page-header"><div><p className="section-label">Preferences</p><h1 className="page-title">Settings</h1><p className="page-subtitle">Control appearance, motion, density and notification behavior.</p></div></header>
   <PasskeySettings user={user} />
   <CampusVerificationPanel />
      <SellerPayoutSettings />
   <section className="surface p-5"><div className="flex items-center gap-3 mb-5"><Monitor size={18} className="text-primary"/><div><h2 className="font-black">Appearance</h2><p className="text-xs text-on-surface/40">Your preference is applied immediately.</p></div></div>
     <div className="grid gap-3 sm:grid-cols-3"><button type="button" aria-pressed={theme==='light'} data-selected={theme==='light'} onClick={()=>{setTheme('light');void saveProfile('light')}} className="rounded-md border border-[var(--md-outline-variant)] p-4 text-left"><Sun size={17}/><div className="mt-3 font-bold">Material Light</div><div className="text-xs text-on-surface/40">Warm, bright campus surfaces.</div>{theme==='light'&&<Check className="mt-2 text-primary" size={15}/>}</button><button type="button" aria-pressed={theme==='dark'} onClick={()=>{setTheme('dark');void saveProfile('dark')}} className={`rounded-md border p-4 text-left ${theme==='dark'?'border-primary/40 bg-primary/10':'border-[var(--md-outline-variant)]'}`}><Moon size={17}/><div className="mt-3 font-bold">Material Dark</div><div className="text-xs text-on-surface/40">Balanced campus default.</div>{theme==='dark'&&<Check className="mt-2 text-primary" size={15}/>}</button><button type="button" aria-pressed={theme==='amoled'} onClick={()=>{setTheme('amoled');void saveProfile('amoled')}} className={`rounded-md border p-4 text-left ${theme==='amoled'?'border-primary/40 bg-primary/10':'border-[var(--md-outline-variant)]'}`}><Sparkles size={17}/><div className="mt-3 font-bold">AMOLED</div><div className="text-xs text-on-surface/40">True-black surfaces for OLED screens.</div>{theme==='amoled'&&<Check className="mt-2 text-primary" size={15}/>}</button></div>
   </section>
   <section className="surface p-5"><div className="flex items-center gap-3 mb-5"><Smartphone size={18} className="text-primary"/><div><h2 className="font-black">Accessibility & comfort</h2><p className="text-xs text-on-surface/40">These preferences are synced to your Campus Plug profile.</p></div></div><div className="divide-y divide-[var(--md-outline-variant)]">{[['reducedMotion','Reduce motion','Respects motion-sensitive users',Sparkles],['compactMode','Compact density','Fit more information on desktop',Monitor],['transactionAlerts','Transaction alerts','Important escrow and payment notifications',Bell],['chatAlerts','Chat alerts','New marketplace and group messages',Volume2]].map(([key,title,desc,Icon])=><label key={key} className="flex min-h-16 cursor-pointer items-center gap-3 py-3"><Icon size={17} className="text-on-surface/50"/><span className="flex-1"><span className="block text-sm font-semibold">{title}</span><span className="block text-xs text-on-surface/45">{desc}</span></span><input type="checkbox" checked={Boolean(prefs[key])} onChange={e=>void update(key,e.target.checked)} aria-label={title}/></label>)}</div></section>
   <section className="surface p-5"><div className="mb-4 flex items-center gap-3"><Bell size={18} className="text-primary"/><div><h2 className="font-black">Academic reminders</h2><p className="text-xs text-on-surface/40">Get in-app alerts before classes and attendance requirements.</p></div></div><label className="flex min-h-16 cursor-pointer items-center gap-3 py-3"><span className="flex-1"><span className="block text-sm font-semibold">Class and attendance alerts</span><span className="block text-xs text-on-surface/45">A reminder 30 minutes before class, and 1 hour before when attendance is required.</span></span><input type="checkbox" checked={prefs.classAlerts !== false} onChange={e=>void update('classAlerts',e.target.checked)} aria-label="Class and attendance alerts"/></label></section>
   <section className="rounded-md border border-primary/20 bg-primary/5 p-4 text-xs text-on-surface/75"><strong className="text-on-surface">Tip:</strong> Reduced motion follows your system preference as well as this setting. Financial actions never rely on offline success states.</section>
   <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">{saveAnnouncement}</p>
 </div>
}

function PasskeySettings({user}){
 const supported=passkeysAvailableOnThisOrigin()
 const [passkeys,setPasskeys]=useState([])
 const [loading,setLoading]=useState(false)
 const [busy,setBusy]=useState(false)
 const [announcement,setAnnouncement]=useState('')
 const emailVerified=Boolean(user?.email_confirmed_at)
 const refresh=useCallback(async()=>{
  if(!user?.id||!supported||!emailVerified)return
  setLoading(true)
  try{
   const {data,error}=await supabase.auth.passkey.list()
   if(error)throw error
   setPasskeys(data||[])
  }catch(error){toast.error(error?.message||'Could not load passkeys')}
  finally{setLoading(false)}
 },[user?.id,supported,emailVerified])
 useEffect(()=>{void refresh()},[refresh])
 const add=async()=>{
  if(!emailVerified){toast.error('Verify the email linked to this Campus Plug account first.');return}
  setBusy(true);setAnnouncement('Waiting for your device to create a passkey')
  try{
   const {error}=await supabase.auth.registerPasskey()
   if(error)throw error
   setAnnouncement('Passkey added')
   toast.success('Passkey added. You can now use it on this device or a synced device.')
   await refresh()
  }catch(error){setAnnouncement('Passkey was not added');toast.error(error?.message||'Could not add passkey')}
  finally{setBusy(false)}
 }
 const remove=async(passkey)=>{
  if(!window.confirm('Remove this passkey from your Campus Plug account?'))return
  setBusy(true)
  try{
   const {error}=await supabase.auth.passkey.delete({passkeyId:passkey.id})
   if(error)throw error
   setPasskeys(rows=>rows.filter(row=>row.id!==passkey.id))
   toast.success('Passkey removed')
  }catch(error){toast.error(error?.message||'Could not remove passkey')}
  finally{setBusy(false)}
 }
 return <section className="surface p-5" aria-busy={busy||loading}>
  <div className="mb-4 flex items-center gap-3"><Fingerprint size={19} className="text-primary"/><div><h2 className="font-black">Passkeys & biometrics</h2><p className="text-xs text-on-surface/45">Use Face ID, fingerprint, device PIN or a synced password-manager passkey.</p></div></div>
  {!supported?<p className="rounded-md border border-outline-variant bg-surface-container-high p-3 text-xs text-on-surface/60">Passkeys need a supported browser on the secure Campus Plug website. Open Campus Plug in Safari, Chrome or another WebAuthn-compatible browser.</p>:!emailVerified?<p className="rounded-md border border-outline-variant bg-surface-container-high p-3 text-xs text-on-surface/60">Verify the email linked to this account first. Once verified, you can add passkeys without changing your Campus Plug account.</p>:<>
   <p className="mb-4 text-xs leading-5 text-on-surface/55">Your face or fingerprint never leaves your device. Passkeys can sync through iCloud Keychain, Google Password Manager or another supported provider. On a different device, choose the option to use a passkey from another device.</p>
   <button type="button" onClick={()=>void add()} disabled={busy||loading} className="btn-primary min-h-11"><Fingerprint size={16}/>{busy?'Working…':'Add a passkey'}</button>
   <div className="mt-4 space-y-2">
    {loading&&<p className="text-xs text-on-surface/45">Loading your passkeys…</p>}
    {!loading&&passkeys.length===0&&<p className="text-xs text-on-surface/45">No passkeys registered yet.</p>}
    {passkeys.map(passkey=><div key={passkey.id} className="flex items-center gap-3 rounded-md border border-outline-variant bg-surface-container-high p-3"><Fingerprint size={17} className="shrink-0 text-primary"/><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{passkey.friendly_name||'Passkey'}</p><p className="text-[10px] text-on-surface/45">Added {new Date(passkey.created_at).toLocaleDateString()}{passkey.last_used_at?' · Last used '+new Date(passkey.last_used_at).toLocaleDateString():''}</p></div><button type="button" className="icon-button" disabled={busy} onClick={()=>void remove(passkey)} aria-label={'Remove '+(passkey.friendly_name||'passkey')}><Trash2 size={15}/></button></div>)}
   </div>
   <p className="sr-only" role="status" aria-live="polite">{announcement}</p>
  </>}
 </section>
}

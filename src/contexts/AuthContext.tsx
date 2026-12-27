import { createContext, useContext, useEffect, useState, useCallback, type ReactNode } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { supabase, validateEduEmail } from '@/lib/supabase'
import { setAuthPersistence } from '@/lib/supabase/client'
import { clearDepartmentToken } from '@/lib/departmentApi'
import { debugError, debugInfo, debugSuccess, debugWarn, startDebugTrace } from '@/lib/debugger'
import { registerDevice, getDeviceHash, checkDeviceBan } from '@/lib/security'
import { registerPasskey, authenticateWithPasskey, passkeysAvailableOnThisOrigin } from '@/lib/passkeys'
import type { Database } from '@/types/database'
import toast from 'react-hot-toast'

type Profile = Database['public']['Tables']['profiles']['Row'] & { magistrate_at?:string|null;juror_streak?:number|null;free_listing_tokens?:number|null;referral_code?:string|null;badges?:string[]|null;department?:string|null;course?:string|null;level?:string|null }
type AuthResult={data?:unknown;error?:unknown;success?:boolean}
type AuthContextValue={session:Session|null;profile:Profile|null;user:User|null;loading:boolean;deviceHash:string|null;isAuthenticated:boolean;passkeySupported:boolean;signUp:(args:{email:string;password:string;fullName:string})=>Promise<AuthResult>;signIn:(args:{email:string;password:string;rememberMe?:boolean})=>Promise<AuthResult>;signInWithPasskey:(rememberMe?:boolean)=>Promise<AuthResult>;addPasskey:(deviceLabel:string)=>Promise<AuthResult>;signOut:()=>Promise<void>;updateProfile:(updates:Partial<Profile>)=>Promise<AuthResult|undefined>;refreshProfile:()=>Promise<Profile|null|undefined>}
const AuthContext=createContext<AuthContextValue|null>(null)
function errorMessage(error:unknown,fallback:string){return error instanceof Error?error.message:fallback}
export function AuthProvider({children}:{children:ReactNode}){
 const[session,setSession]=useState<Session|null>(null),[profile,setProfile]=useState<Profile|null>(null),[loading,setLoading]=useState(true),[deviceHash,setDeviceHash]=useState<string|null>(null)
 const fetchProfile=useCallback(async(userId:string)=>{const t=startDebugTrace('profile.fetch',{userId});const{data,error}=await supabase.from('profiles').select('*').eq('id',userId).maybeSingle();if(data){
  let resolved=data;
  // Institution membership is claimed only after Supabase Auth confirms the
  // account email. The database derives the institution from its allowlist;
  // the browser never writes a university label as proof of identity.
  const{data:{user}}=await supabase.auth.getUser();
  if(user?.id===userId&&user.email_confirmed_at){
   const{valid:approvedInstitutionEmail}=await validateEduEmail(user.email||'');
   if(approvedInstitutionEmail){
    const{error:claimError}=await supabase.rpc('claim_my_institution_membership');
    if(claimError) debugWarn('auth','Verified institution claim unavailable',{userId,error:claimError.message});
    else {
    const{data:refreshed,error:refreshError}=await supabase.from('profiles').select('*').eq('id',userId).maybeSingle();
     if(!refreshError&&refreshed) resolved=refreshed;
    }
   }
  }
  setProfile(resolved as Profile);t.end('profile.fetch success',{userId,hasUniversity:Boolean(resolved.university),university:resolved.university,hasPrimaryInstitution:Boolean(resolved.primary_institution_id)});return resolved as Profile}if(error){t.fail(error,{userId});debugError('auth','Profile hydration query failed',{userId,error});return null}const{data:{user}}=await supabase.auth.getUser();if(!user||user.id!==userId){debugWarn('auth','Profile bootstrap skipped: authenticated user unavailable',{userId});return null}const fullName=typeof user.user_metadata?.full_name==='string'&&user.user_metadata.full_name.trim()?user.user_metadata.full_name.trim():((user.email||'').split('@')[0]);const{data:created,error:createError}=await supabase.from('profiles').insert({id:user.id,email:user.email||'',full_name:fullName,is_verified:false}).select().single();if(createError){t.fail(createError,{userId});debugError('auth','Profile bootstrap failed',{userId,createError});return null}setProfile(created as Profile);t.end('profile.bootstrap success',{userId,hasUniversity:Boolean(created.university),university:created.university});return created as Profile},[])
 const hydrateSession=useCallback(async(nextSession:Session|null)=>{
  debugInfo('auth','Session hydration started',{hasSession:Boolean(nextSession),userId:nextSession?.user?.id})
  setSession(nextSession)
  if(!nextSession?.user){
   clearDepartmentToken()
   setProfile(null)
   debugInfo('auth','Session cleared')
   return
  }
  const userId=nextSession.user.id
  // Never hold the whole application behind profile enrichment or device
  // registration. Auth is established as soon as Supabase returns the session;
  // secondary checks continue safely in the background.
  void (async()=>{
   try{
    await fetchProfile(userId)
    const{data:{session:currentSession}}=await supabase.auth.getSession()
    if(currentSession?.user?.id!==userId)return
    await registerDevice(userId)
    debugSuccess('auth','Device registration completed',{userId})
   }catch(error:unknown){
    debugError('auth','Background profile/device hydration failed',{userId,error})
    if(errorMessage(error,'').startsWith('DEVICE_BANNED')){
     await supabase.auth.signOut()
     setSession(null)
     setProfile(null)
     toast.error('🚫 This device has been flagged for policy violations.')
    }
   }
  })()
 },[fetchProfile])
 useEffect(()=>{
  let disposed=false
  let authEventVersion=0
  getDeviceHash().then(h=>{if(!disposed)setDeviceHash(h);debugInfo('auth','Device hash available')}).catch(error=>debugWarn('auth','Device hash unavailable',{error}))
  const{data:{subscription}}=supabase.auth.onAuthStateChange((event,next)=>{
   const version=++authEventVersion
   debugInfo('auth','Auth state changed',{event,hasSession:Boolean(next),userId:next?.user?.id})
   setTimeout(async()=>{
    if(disposed||version!==authEventVersion)return
    await hydrateSession(next)
    if(!disposed&&version===authEventVersion)setLoading(false)
   },0)
  })
  const initialVersion=authEventVersion
  supabase.auth.getSession().then(async({data:{session},error})=>{
   if(disposed||authEventVersion!==initialVersion)return
   if(error)debugWarn('auth','Initial session lookup returned an error',{message:error.message})
   debugInfo('auth','Initial auth session loaded',{hasSession:Boolean(session),userId:session?.user?.id})
   await hydrateSession(session)
   if(!disposed&&authEventVersion===initialVersion)setLoading(false)
  }).catch(error=>{
   debugError('auth','Initial session bootstrap failed',{error})
   if(!disposed&&authEventVersion===initialVersion)setLoading(false)
  })
  return()=>{disposed=true;subscription.unsubscribe()}
 },[hydrateSession])
 const signUp=async({email,password,fullName}:{email:string;password:string;fullName:string})=>{
  const t=startDebugTrace('auth.signUp',{emailDomain:email.split('@')[1]});
  const appBaseUrl=new URL(import.meta.env.BASE_URL,window.location.origin).toString().replace(/\/+$/,'');
  try{
   if(await checkDeviceBan()){toast.error('This device is restricted from creating new accounts.');t.fail('DEVICE_BANNED');return{error:'DEVICE_BANNED'}}
  }catch(error:unknown){toast.error('Security check unavailable. Please try again.');t.fail(error);return{error}}
  const{data,error}=await supabase.auth.signUp({
   email:email.trim().toLowerCase(),
   password,
   options:{data:{full_name:fullName.trim()},emailRedirectTo:`${appBaseUrl}/auth`}
  });
  if(error){toast.error(error.message);t.fail(error);return{error}}
  if(data.user){
   const{data:profileData,error:profileError}=await supabase.from('profiles')
    .update({full_name:fullName.trim()}).eq('id',data.user.id).select().maybeSingle();
   if(profileError)debugError('auth','Initial profile update failed',{userId:data.user.id,error:profileError});
   else if(profileData)debugSuccess('auth','Initial profile update succeeded',{userId:data.user.id});
   const{error:tokenError}=await supabase.rpc('provision_my_emergency_tokens');
   if(tokenError)debugWarn('auth','Initial emergency token provisioning unavailable',{error:tokenError.message});
  }
  toast.success('Account created. Confirm your email, then submit campus evidence in Settings if your university email is unavailable.');
  t.end('auth.signUp success',{hasUser:Boolean(data.user)});
  return{data};
 }
 const signIn=async({email,password,rememberMe=true}:{email:string;password:string;rememberMe?:boolean})=>{
  const identifier=email.trim()
  const isMatric=!identifier.includes('@')
  const t=startDebugTrace('auth.signIn',{identifierType:isMatric?'matric':'email',rememberMe})
  try{if(await checkDeviceBan()){toast.error('🚫 This device is restricted from signing in.');t.fail('DEVICE_BANNED');return{error:'DEVICE_BANNED'}}}
  catch(error:unknown){toast.error('Security check unavailable. Please try again.');t.fail(error);return{error}}
  setAuthPersistence(rememberMe)
  if(isMatric){
   const {data,error}=await supabase.functions.invoke('sign-in-with-matric',{body:{matric_number:identifier,password}})
   if(error){
    let message='Campus Plug matric sign-in works only after optional account linking. If you only have department credentials, use the separate Department Plug login with your matric number and department password.'
    try{const payload=await (error as any).context?.json?.();if(typeof payload?.error==='string')message=payload.error}catch{}
    toast.error(message);t.fail(message);return{error:message}
   }
   const access_token=data?.session?.access_token
   const refresh_token=data?.session?.refresh_token
   if(!access_token||!refresh_token){const message='Matric sign-in returned an incomplete session. Try email sign-in instead.';toast.error(message);t.fail(message);return{error:message}}
   const {data:sessionData,error:sessionError}=await supabase.auth.setSession({access_token,refresh_token})
   if(sessionError){toast.error('Unable to establish your Campus Plug session. Try again.');t.fail(sessionError);return{error:sessionError}}
   debugSuccess('auth','Matric-number sign-in succeeded',{userId:sessionData.user?.id});t.end('auth.signIn matric success');return{data:sessionData}
  }
  const {data,error}=await supabase.auth.signInWithPassword({email:identifier,password})
  if(error){toast.error(error.message);t.fail(error);return{error}}
  debugSuccess('auth','Password sign-in succeeded',{userId:data.user?.id});t.end('auth.signIn email success');return{data}
 }
 const signInWithPasskey=async(rememberMe=true)=>{if(!passkeysAvailableOnThisOrigin()){toast.error('Passkeys are unavailable on this device or website');return{error:'NOT_SUPPORTED'}}try{if(await checkDeviceBan()){toast.error('🚫 This device is restricted from signing in.');return{error:'DEVICE_BANNED'}}}catch(error:unknown){toast.error('Security check unavailable. Please try again.');return{error}}setAuthPersistence(rememberMe);try{const result=await authenticateWithPasskey();toast.success('Signed in with your passkey! 🔐');debugSuccess('auth','Passkey authentication succeeded',{userId:result.user?.id});return{data:result}}catch(error:unknown){const message=errorMessage(error,'Passkey authentication failed');toast.error(message);debugError('auth','Passkey authentication failed',{error});return{error:message}}}
 const addPasskey=async(_deviceLabel:string)=>{if(!session?.user)return{error:'Not authenticated'};try{await registerPasskey(session.user);toast.success('🔐 Passkey registered! Use biometrics to sign in next time.');debugSuccess('auth','Passkey registered',{userId:session.user.id});return{success:true}}catch(error:unknown){toast.error(errorMessage(error,'Passkey registration failed'));debugError('auth','Passkey registration failed',{error});return{error:errorMessage(error,'Passkey registration failed')}}}
 const signOut=async()=>{debugInfo('auth','Sign-out started',{userId:session?.user?.id});clearDepartmentToken();await supabase.auth.signOut();setProfile(null);debugSuccess('auth','Sign-out completed')}
 const updateProfile=async(updates:Partial<Profile>)=>{if(!session?.user)return;const safeUpdates:Partial<Profile>={};if(updates.full_name!==undefined)safeUpdates.full_name=String(updates.full_name).trim().slice(0,120);if(updates.department!==undefined)safeUpdates.department=String(updates.department).trim().slice(0,120);if(updates.course!==undefined)safeUpdates.course=String(updates.course).trim().slice(0,120);if(updates.level!==undefined)safeUpdates.level=updates.level;if(updates.bio!==undefined)safeUpdates.bio=String(updates.bio).trim().slice(0,1000);if(Object.keys(safeUpdates).length===0)return{error:'No editable profile fields supplied'};const profileUpdate=safeUpdates as unknown as Database['public']['Tables']['profiles']['Update'];const{data,error}=await supabase.from('profiles').update(profileUpdate).eq('id',session.user.id).select().single();if(error){debugError('auth','Profile update failed',{userId:session.user.id,error});toast.error('Failed to update profile');return{error}}setProfile(data as Profile);debugSuccess('auth','Profile update succeeded',{userId:session.user.id,fields:Object.keys(safeUpdates)});toast.success('Profile updated!');return{data}}
 const refreshProfile=()=>session?.user?fetchProfile(session.user.id):Promise.resolve(undefined)
 return <AuthContext.Provider value={{session,profile,user:session?.user??null,loading,deviceHash,isAuthenticated:!!session,passkeySupported:passkeysAvailableOnThisOrigin(),signUp,signIn,signInWithPasskey,addPasskey,signOut,updateProfile,refreshProfile}}>{children}</AuthContext.Provider>
}
export const useAuth=():AuthContextValue=>{const ctx=useContext(AuthContext);if(!ctx)throw new Error('useAuth must be used within AuthProvider');return ctx}

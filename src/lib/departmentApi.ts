const API_BASE=(import.meta.env.VITE_DEPARTMENT_API_URL||'https://campus-plug-department-api-1cr4.onrender.com').replace(/\/$/,'')
export type DepartmentSession={id:string;course_code:string;title:string;starts_at:string;ends_at:string;venue:string|null;status:string;attendance_status:string|null;checked_in_at:string|null}
export type DepartmentPost={id:string;kind:string;title:string;body:string;category:string|null;source_url:string|null;created_at:string;author_name:string}
export type DepartmentStudent={id:string;matric_number:string;full_name:string;department:string;programme:string|null;level:string|null;role:string;must_change_password:boolean}
const TOKEN_KEY='cp_department_token_v1'
export function getDepartmentToken(){return sessionStorage.getItem(TOKEN_KEY)}
export function setDepartmentToken(token:string){sessionStorage.setItem(TOKEN_KEY,token)}
export function clearDepartmentToken(){sessionStorage.removeItem(TOKEN_KEY)}
async function request<T>(path:string,init:RequestInit={}):Promise<T>{
 if(!API_BASE)throw new Error('Department service is not configured yet. Contact the Campus Plug team.')
 const token=getDepartmentToken()
 const response=await fetch(API_BASE+path,{...init,headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{}),...init.headers}})
 const payload=await response.json().catch(()=>({error:'Unexpected server response'}))
 if(!response.ok)throw new Error(payload.error||'Department request failed')
 return payload as T
}
async function identityRequest<T>(path:string,body:unknown,method='POST'):Promise<T>{
 if(!API_BASE)throw new Error('Department service is not configured yet.')
 const response=await fetch(API_BASE+path,{method,headers:{'Content-Type':'application/json'},...(method==='GET'?{}:{body:JSON.stringify(body)})})
 const payload=await response.json().catch(()=>({error:'Unexpected server response'}))
 if(!response.ok)throw new Error(payload.error||'Department request failed')
 return payload as T
}
export type DepartmentDirectoryItem={university:string;faculty:string|null;name:string;slug:string}
export async function departmentDirectory(){return identityRequest<{departments:DepartmentDirectoryItem[]}>('/api/v1/departments',{},'GET')}
export async function linkDepartmentIdentity(access_token:string,matric_number:string,department_password:string){
 const result=await identityRequest<{access_token:string;must_change_password:boolean;student:{id:string;matric_number:string;role:string}}>('/api/v1/auth/link-campus-plug',{access_token,matric_number,department_password})
 setDepartmentToken(result.access_token);return result
}
export async function departmentCampusPlugSignIn(access_token:string){
 const result=await identityRequest<{access_token:string;must_change_password:boolean;student:{id:string;matric_number:string;role:string}}>('/api/v1/auth/campus-plug',{access_token})
 setDepartmentToken(result.access_token);return result
}
export async function setDepartmentIntegration(access_token:string,enabled:boolean){
 return identityRequest<{success:boolean;enabled:boolean}>('/api/v1/auth/integration',{access_token,enabled},'PATCH')
}
export async function departmentLogin(matric_number:string,password:string){const result=await request<{access_token:string;must_change_password:boolean;student:{id:string;matric_number:string;role:string}}>('/api/v1/auth/login',{method:'POST',body:JSON.stringify({matric_number,password})});setDepartmentToken(result.access_token);return result}
export async function departmentMe(){return request<{student:DepartmentStudent}>('/api/v1/auth/me')}
export async function changeDepartmentPassword(current_password:string,new_password:string){const result=await request<{success:boolean;access_token:string}>('/api/v1/auth/password',{method:'PATCH',body:JSON.stringify({current_password,new_password})});setDepartmentToken(result.access_token);return result}
export async function departmentSessions(){return request<{sessions:DepartmentSession[]}>('/api/v1/attendance/sessions')}
export async function exportDepartmentAttendance(session_id:string):Promise<string>{
 if(!API_BASE)throw new Error('Department service is not configured yet.')
 const token=getDepartmentToken()
 const response=await fetch(`${API_BASE}/api/v1/attendance/sessions/${encodeURIComponent(session_id)}/export`,{headers:token?{Authorization:`Bearer ${token}`}:{}})
 if(!response.ok){const payload=await response.json().catch(()=>({}));throw new Error(payload.error||'Unable to export attendance')}
 return response.text()
}

export async function departmentFeed(){return request<{posts:DepartmentPost[]}>('/api/v1/feed')}
export async function departmentResources(){return request<{resources:{id:string;title:string;url:string;kind:string;created_at:string}[]}>('/api/v1/resources')}
export async function departmentCheckIn(session_id:string,challenge_id:string,nonce:string){return request<{success:boolean}>('/api/v1/attendance/check-in',{method:'POST',body:JSON.stringify({session_id,challenge_id,nonce})})}

export async function createAttendanceChallenge(session_id:string){return request<{challenge_id:string;nonce:string;expires_in:number}>('/api/v1/attendance/challenge',{method:'POST',body:JSON.stringify({session_id})})}

export type DepartmentMessage={id:string;body:string;media_url:string|null;created_at:string;author_name:string}
export async function departmentChat(){return request<{messages:DepartmentMessage[]}>('/api/v1/chat')}
export async function sendDepartmentMessage(body:string,media_url?:string){return request<{id:string}>('/api/v1/chat',{method:'POST',body:JSON.stringify({body,media_url})})}
export async function updateDepartmentPrivacy(show_email:boolean,show_level:boolean){return request<{success:boolean}>('/api/v1/auth/privacy',{method:'PATCH',body:JSON.stringify({show_email,show_level})})}

export async function createDepartmentSession(input:{course_code:string;title:string;starts_at:string;ends_at:string;venue?:string}){return request<{id:string}>('/api/v1/attendance/sessions',{method:'POST',body:JSON.stringify(input)})}
export async function createDepartmentPost(input:{kind:string;title:string;body:string;category?:string;source_url?:string}){return request<{id:string}>('/api/v1/feed',{method:'POST',body:JSON.stringify(input)})}
export async function importDepartmentStudent(input:{matric_number:string;full_name:string;surname:string;email?:string;programme?:string;level?:string}){return request<{success:boolean}>('/api/v1/admin/students',{method:'POST',body:JSON.stringify(input)})}
export async function createDepartmentResource(input:{title:string;url:string;kind:string}){return request<{id:string}>('/api/v1/resources',{method:'POST',body:JSON.stringify(input)})}
export async function departmentReports(){return request<{reports:{id:string;target_type:string;target_id:string;reason:string;details:string|null;status:string;created_at:string}[]}>('/api/v1/reports')}
export async function reviewDepartmentReport(id:string,status:string){return request<{success:boolean}>(`/api/v1/reports/${id}/review`,{method:'PATCH',body:JSON.stringify({status})})}

export async function createDepartmentReport(target_type:string,target_id:string,reason:string,details?:string){return request<{success:boolean}>('/api/v1/reports',{method:'POST',body:JSON.stringify({target_type,target_id,reason,details})})}

export type DepartmentRequest={id:string;category:string;subject:string;description:string;status:string;response:string|null;created_at:string;updated_at:string}
export async function createDepartmentRequest(input:{category:string;subject:string;description:string}){return request<{id:string;status:string}>('/api/v1/requests',{method:'POST',body:JSON.stringify(input)})}
export async function myDepartmentRequests(){return request<{requests:DepartmentRequest[]}>('/api/v1/requests/me')}
export async function adminDepartmentRequests(){return request<{requests:DepartmentRequest[]}>('/api/v1/admin/requests')}
export async function reviewDepartmentRequest(id:string,status:string,response:string){return request<{success:boolean}>(`/api/v1/admin/requests/${id}`,{method:'PATCH',body:JSON.stringify({status,response})})}
export async function bulkImportDepartmentStudents(items:{matric_number:string;full_name:string;surname:string;programme?:string;level?:string}[]){return request<{created:number;skipped_existing:number;total_processed:number;student_details_returned:boolean}>('/api/v1/admin/students/bulk',{method:'POST',body:JSON.stringify(items)})}

export async function departmentHealth(){return request<{status:string;service:string}>('/healthz')}

export async function setDepartmentStudentRole(matric_number:string,role:string){return request<{success:boolean;sessions_revoked:boolean}>('/api/v1/admin/students/role',{method:'PATCH',body:JSON.stringify({matric_number,role})})}
export async function cancelDepartmentSession(id:string){return request<{success:boolean}>('/api/v1/attendance/sessions/'+encodeURIComponent(id)+'/cancel',{method:'POST'})}

use axum::{extract::{Path, State}, http::{header, HeaderMap, Method, StatusCode}, response::IntoResponse, routing::{get, post, patch}, Json, Router};
use argon2::{password_hash::{PasswordHash, PasswordHasher, PasswordVerifier, SaltString}, Argon2};
use chrono::{Duration, Utc};
use jsonwebtoken::{decode, encode, DecodingKey, EncodingKey, Header, Validation};
use rand_core::{OsRng, RngCore};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sqlx::{postgres::PgPoolOptions, PgPool, Row};
use std::{env, net::SocketAddr, sync::Arc};
use tower_http::{cors::CorsLayer, limit::RequestBodyLimitLayer, trace::TraceLayer};
use uuid::Uuid;

#[derive(Clone)] struct AppState { db: PgPool, jwt_secret: Arc<String>, supabase_url: String, supabase_anon_key: String, http: reqwest::Client }
#[derive(Debug, Serialize, Deserialize)] struct Claims { sub: String, matric: String, role: String, must_change_password: bool, #[serde(default)] auth_version: i32, #[serde(default)] auth_source: Option<String>, #[serde(default)] campus_plug_user_id: Option<String>, exp: usize, iat: usize }
struct DepartmentTokenIdentity {
    student_id: Uuid,
    matric: String,
    role: String,
    must_change_password: bool,
    auth_version: i32,
    auth_source: Option<String>,
    campus_plug_user_id: Option<String>,
}
#[derive(Deserialize)] struct Login { matric_number: String, password: String }
#[derive(Deserialize)] struct CampusLink { access_token: String, matric_number: String, department_password: String }
#[derive(Deserialize)] struct SupabaseToken { access_token: String }
#[derive(Deserialize)] struct IntegrationToggle { access_token: String, enabled: bool }
#[derive(Deserialize)] struct ChangePassword { current_password: String, new_password: String }
#[derive(Deserialize)] struct CheckIn { session_id: Uuid, challenge_id: Uuid, nonce: String }
#[derive(Deserialize)] struct CreateSession { course_code: String, title: String, starts_at: chrono::DateTime<Utc>, ends_at: chrono::DateTime<Utc>, venue: Option<String> }
#[derive(Deserialize)] struct CreatePost { kind: String, title: String, body: String, category: Option<String>, source_url: Option<String> }
#[derive(Deserialize)] struct CreateReport { target_type: String, target_id: Uuid, reason: String, details: Option<String> }
#[derive(Deserialize)] struct CreateResource { title:String, url:String, kind:String }
#[derive(Deserialize)] struct ReviewReport { status:String }
#[derive(Deserialize)] struct RoleChange { role:String }
#[derive(Deserialize)] struct RoleChangeByMatric { matric_number:String, role:String }
#[derive(Deserialize)] struct CreateMessage { body:String, media_url:Option<String> }
#[derive(Deserialize)] struct PrivacyUpdate { show_email:bool, show_level:bool }
#[derive(Deserialize)] struct CreateRequest { category:String, subject:String, description:String }
#[derive(Deserialize)] struct ReviewRequest { status:String, response:Option<String> }
#[derive(Deserialize)] struct BulkImportStudent { matric_number:String, full_name:String, surname:String, email:Option<String>, programme:Option<String>, level:Option<String> }

#[derive(Deserialize)] struct ImportStudent { matric_number: String, full_name: String, surname: String, email: Option<String>, programme: Option<String>, level: Option<String> }

fn auth_version_is_current(claimed: i32, current: i32) -> bool { claimed > 0 && claimed == current }
fn is_assignable_department_role(role: &str) -> bool { ["student","course_rep","assistant_course_rep","class_governor"].contains(&role) }
fn can_export_session_register(role: &str, session_creator: &str, actor: &str) -> bool { role != "department_admin" && session_creator == actor }

fn response_error(status: StatusCode, message: &str) -> (StatusCode, Json<Value>) { (status, Json(json!({"error":message}))) }
async fn bearer(headers: &HeaderMap, secret: &str, db: &PgPool) -> Result<Claims, (StatusCode, Json<Value>)> {
    let token = headers.get(header::AUTHORIZATION).and_then(|v| v.to_str().ok()).and_then(|v| v.strip_prefix("Bearer ")).ok_or_else(|| response_error(StatusCode::UNAUTHORIZED,"Authentication required"))?;
    let mut claims = decode::<Claims>(token, &DecodingKey::from_secret(secret.as_bytes()), &Validation::default())
        .map(|d| d.claims)
        .map_err(|_| response_error(StatusCode::UNAUTHORIZED,"Session expired or invalid"))?;
    let student_id = Uuid::parse_str(&claims.sub).map_err(|_| response_error(StatusCode::UNAUTHORIZED,"Invalid session"))?;
    let account = sqlx::query("SELECT matric_number, role, must_change_password, auth_version, campus_plug_user_id, campus_plug_enabled FROM cp_students WHERE id=$1 AND is_active=true")
        .bind(student_id)
        .fetch_optional(db)
        .await
        .map_err(|_| response_error(StatusCode::SERVICE_UNAVAILABLE,"Authentication service temporarily unavailable"))?
        .ok_or_else(|| response_error(StatusCode::UNAUTHORIZED,"Account unavailable"))?;
    let current_version: i32 = account.get("auth_version");
    if !auth_version_is_current(claims.auth_version, current_version) {
        return Err(response_error(StatusCode::UNAUTHORIZED,"Session revoked; sign in again"));
    }
    claims.matric = account.get("matric_number");
    claims.role = account.get("role");
    claims.must_change_password = account.get("must_change_password");
    if claims.auth_source.as_deref() == Some("campus_plug") {
        let linked_user: Option<Uuid> = account.get("campus_plug_user_id");
        let enabled: bool = account.get("campus_plug_enabled");
        if !enabled || linked_user.map(|id| id.to_string()) != claims.campus_plug_user_id {
            return Err(response_error(StatusCode::UNAUTHORIZED, "Department integration is disabled; reconnect Campus Plug"));
        }
    }
    Ok(claims)
}
fn hash_password(password: &str) -> Result<String, String> {
    let salt=SaltString::generate(&mut OsRng);
    Argon2::default().hash_password(password.as_bytes(),&salt).map(|h|h.to_string()).map_err(|e|e.to_string())
}
fn verify_password(password:&str, hash:&str)->bool { PasswordHash::new(hash).ok().map(|p|Argon2::default().verify_password(password.as_bytes(),&p).is_ok()).unwrap_or(false) }
async fn health()->impl IntoResponse { Json(json!({"status":"ok","service":"campus-plug-department-api"})) }

async fn verify_supabase_identity(s: &AppState, access_token: &str) -> Result<(Uuid, String), (StatusCode, Json<Value>)> {
    if s.supabase_url.is_empty() || s.supabase_anon_key.is_empty() {
        return Err(response_error(StatusCode::SERVICE_UNAVAILABLE, "Campus Plug single sign-on is not configured yet"));
    }
    let endpoint = format!("{}/auth/v1/user", s.supabase_url.trim_end_matches('/'));
    let response = s.http.get(endpoint).header("apikey", &s.supabase_anon_key).bearer_auth(access_token).send().await
        .map_err(|_| response_error(StatusCode::SERVICE_UNAVAILABLE, "Campus Plug identity service is unavailable"))?;
    if !response.status().is_success() {
        return Err(response_error(StatusCode::UNAUTHORIZED, "Your Campus Plug session is invalid or expired"));
    }
    let user: Value = response.json().await.map_err(|_| response_error(StatusCode::UNAUTHORIZED, "Campus Plug identity response was invalid"))?;
    let id = user.get("id").and_then(Value::as_str).and_then(|v| Uuid::parse_str(v).ok())
        .ok_or_else(|| response_error(StatusCode::UNAUTHORIZED, "Campus Plug identity is missing"))?;
    let email = user.get("email").and_then(Value::as_str).unwrap_or("").trim().to_lowercase();
    let email_confirmed = user.get("email_confirmed_at").and_then(Value::as_str).is_some();
    if email.is_empty() || !email_confirmed { return Err(response_error(StatusCode::FORBIDDEN, "A confirmed email is required to link department services")); }
    Ok((id, email))
}

fn issue_department_token(s: &AppState, identity: DepartmentTokenIdentity) -> Result<String, (StatusCode, Json<Value>)> {
    let DepartmentTokenIdentity { student_id, matric, role, must_change_password, auth_version, auth_source, campus_plug_user_id } = identity;
    let now = Utc::now();
    let lifetime = if auth_source.as_deref() == Some("campus_plug") { Duration::hours(1) } else { Duration::hours(12) };
    let claims = Claims {
        sub: student_id.to_string(), matric, role, must_change_password, auth_version, auth_source, campus_plug_user_id,
        iat: now.timestamp() as usize, exp: (now + lifetime).timestamp() as usize,
    };
    encode(&Header::default(), &claims, &EncodingKey::from_secret(s.jwt_secret.as_bytes()))
        .map_err(|_| response_error(StatusCode::INTERNAL_SERVER_ERROR, "Unable to create department session"))
}

async fn list_departments(State(s):State<AppState>) -> impl IntoResponse {
    match sqlx::query("SELECT d.university,d.faculty,d.name,d.slug FROM cp_departments d WHERE d.is_active=true AND NOT (d.name='Building Department' AND EXISTS (SELECT 1 FROM cp_departments canonical WHERE canonical.university=d.university AND canonical.name='Building')) ORDER BY d.university,d.faculty NULLS LAST,d.name").fetch_all(&s.db).await {
        Ok(rows) => Json(json!({"departments": rows.iter().map(|r| json!({"university":r.get::<String,_>("university"),"faculty":r.get::<Option<String>,_>("faculty"),"name":r.get::<String,_>("name"),"slug":r.get::<String,_>("slug")})).collect::<Vec<_>>()})).into_response(),
        Err(_) => response_error(StatusCode::INTERNAL_SERVER_ERROR, "Unable to load department directory").into_response()
    }
}

async fn link_campus_plug(State(s):State<AppState>, Json(input):Json<CampusLink>) -> impl IntoResponse {
    let (user_id, _email) = match verify_supabase_identity(&s, &input.access_token).await { Ok(v)=>v, Err(e)=>return e.into_response() };
    let matric = input.matric_number.trim().to_uppercase();
    if matric.is_empty() || input.department_password.is_empty() { return response_error(StatusCode::BAD_REQUEST, "Matric number and current department password are required").into_response(); }
    let row = match sqlx::query("SELECT id,password_hash,is_active,auth_version,role,must_change_password,matric_number FROM cp_students WHERE matric_number=$1").bind(&matric).fetch_optional(&s.db).await {
        Ok(Some(row))=>row, Ok(None)=>return response_error(StatusCode::UNAUTHORIZED,"Department credentials could not be verified").into_response(),
        Err(_)=>return response_error(StatusCode::INTERNAL_SERVER_ERROR,"Unable to link department account").into_response()
    };
    let hash: String = row.get("password_hash");
    if !row.get::<bool,_>("is_active") || !verify_password(&input.department_password,&hash) {
        return response_error(StatusCode::UNAUTHORIZED,"Department credentials could not be verified").into_response();
    }
    let student_id:Uuid=row.get("id");
    let linked=sqlx::query("UPDATE cp_students SET campus_plug_user_id=$1,campus_plug_enabled=true,campus_plug_linked_at=COALESCE(campus_plug_linked_at,now()),updated_at=now() WHERE id=$2 AND (campus_plug_user_id IS NULL OR campus_plug_user_id=$1)")
        .bind(user_id).bind(student_id).execute(&s.db).await;
    match linked {
        Ok(result) if result.rows_affected()==1 => {
            let must:bool=row.get("must_change_password");
            let role:String=row.get("role");
            let token=match issue_department_token(&s, DepartmentTokenIdentity { student_id, matric:matric.clone(), role:role.clone(), must_change_password:must, auth_version:row.get("auth_version"), auth_source:Some("campus_plug".into()), campus_plug_user_id:Some(user_id.to_string()) }) {Ok(v)=>v,Err(e)=>return e.into_response()};
            Json(json!({"access_token":token,"token_type":"Bearer","expires_in":3600,"must_change_password":must,"student":{"id":student_id,"matric_number":matric,"role":role},"linked":true})).into_response()
        },
        Ok(_)=>response_error(StatusCode::CONFLICT,"This department account is already linked to another Campus Plug identity").into_response(),
        Err(e) if e.to_string().contains("unique")=>response_error(StatusCode::CONFLICT,"This Campus Plug account is already linked to another department account").into_response(),
        Err(_)=>response_error(StatusCode::INTERNAL_SERVER_ERROR,"Unable to save account link").into_response()
    }
}

async fn campus_plug_sso(State(s):State<AppState>, Json(input):Json<SupabaseToken>) -> impl IntoResponse {
    let (user_id, _email)=match verify_supabase_identity(&s,&input.access_token).await {Ok(v)=>v,Err(e)=>return e.into_response()};
    let row=match sqlx::query("SELECT id,matric_number,role,must_change_password,auth_version,campus_plug_enabled FROM cp_students WHERE campus_plug_user_id=$1 AND is_active=true").bind(user_id).fetch_optional(&s.db).await {
        Ok(Some(v))=>v,Ok(None)=>return response_error(StatusCode::NOT_FOUND,"No active department link was found. Connect your department account first.").into_response(),
        Err(_)=>return response_error(StatusCode::INTERNAL_SERVER_ERROR,"Unable to open department workspace").into_response()
    };
    if !row.get::<bool,_>("campus_plug_enabled") { return response_error(StatusCode::FORBIDDEN,"Department integration is turned off for this Campus Plug account").into_response(); }
    let student_id:Uuid=row.get("id");let matric:String=row.get("matric_number");let role:String=row.get("role");let must:bool=row.get("must_change_password");
    let token=match issue_department_token(&s, DepartmentTokenIdentity { student_id, matric:matric.clone(), role:role.clone(), must_change_password:must, auth_version:row.get("auth_version"), auth_source:Some("campus_plug".into()), campus_plug_user_id:Some(user_id.to_string()) }) {Ok(v)=>v,Err(e)=>return e.into_response()};
    let _=sqlx::query("UPDATE cp_students SET last_login_at=now() WHERE id=$1").bind(student_id).execute(&s.db).await;
    Json(json!({"access_token":token,"token_type":"Bearer","expires_in":3600,"must_change_password":must,"student":{"id":student_id,"matric_number":matric,"role":role},"linked":true})).into_response()
}

async fn set_campus_plug_integration(State(s):State<AppState>, Json(input):Json<IntegrationToggle>) -> impl IntoResponse {
    let (user_id,_email)=match verify_supabase_identity(&s,&input.access_token).await {Ok(v)=>v,Err(e)=>return e.into_response()};
    match sqlx::query("UPDATE cp_students SET campus_plug_enabled=$1,auth_version=auth_version+1,updated_at=now() WHERE campus_plug_user_id=$2 AND is_active=true").bind(input.enabled).bind(user_id).execute(&s.db).await {
        Ok(result) if result.rows_affected()==1=>Json(json!({"success":true,"enabled":input.enabled})).into_response(),
        Ok(_)=>response_error(StatusCode::NOT_FOUND,"No linked department account was found").into_response(),
        Err(_)=>response_error(StatusCode::INTERNAL_SERVER_ERROR,"Unable to update department integration").into_response()
    }
}


/// Readiness is separate from liveness: only return ready when PostgreSQL is reachable.
async fn ready(State(s):State<AppState>)->impl IntoResponse {
    match sqlx::query("SELECT 1").execute(&s.db).await {
        Ok(_) => (StatusCode::OK, Json(json!({"status":"ready","service":"campus-plug-department-api","database":"available"}))),
        Err(_) => (StatusCode::SERVICE_UNAVAILABLE, Json(json!({"status":"not_ready","service":"campus-plug-department-api","database":"unavailable"}))),
    }
}

async fn login(State(s):State<AppState>,Json(input):Json<Login>)->impl IntoResponse {
    let matric=input.matric_number.trim().to_uppercase();
    if matric.is_empty() || input.password.is_empty() { return response_error(StatusCode::BAD_REQUEST,"Matric number and password are required").into_response(); }
    let row=sqlx::query("SELECT id, matric_number, password_hash, role, must_change_password, is_active, auth_version FROM cp_students WHERE matric_number=$1")
        .bind(&matric).fetch_optional(&s.db).await;
    let row=match row { Ok(Some(r))=>r,Ok(None)=>return response_error(StatusCode::UNAUTHORIZED,"Invalid matric number or password").into_response(),Err(_)=>return response_error(StatusCode::INTERNAL_SERVER_ERROR,"Unable to sign in").into_response() };
    let hash:String=row.get("password_hash");
    if !row.get::<bool,_>("is_active") || !verify_password(&input.password,&hash) { return response_error(StatusCode::UNAUTHORIZED,"Invalid matric number or password").into_response(); }
    let id:Uuid=row.get("id"); let role:String=row.get("role"); let must:bool=row.get("must_change_password");
    let now=Utc::now();
    let auth_version: i32 = row.get("auth_version");
    let claims=Claims{sub:id.to_string(),matric:matric.clone(),role:role.clone(),must_change_password:must,auth_version,auth_source:None,campus_plug_user_id:None,iat:now.timestamp() as usize,exp:(now+Duration::hours(12)).timestamp() as usize};
    let token=match encode(&Header::default(),&claims,&EncodingKey::from_secret(s.jwt_secret.as_bytes())) {Ok(t)=>t,Err(_)=>return response_error(StatusCode::INTERNAL_SERVER_ERROR,"Unable to create session").into_response()};
    let _=sqlx::query("UPDATE cp_students SET last_login_at=now() WHERE id=$1").bind(id).execute(&s.db).await;
    (StatusCode::OK,Json(json!({"access_token":token,"token_type":"Bearer","expires_in":3600,"must_change_password":must,"student":{"id":id,"matric_number":matric,"role":role}}))).into_response()
}
async fn me(State(s):State<AppState>,headers:HeaderMap)->impl IntoResponse {
    let c=match bearer(&headers,&s.jwt_secret,&s.db).await{Ok(c)=>c,Err(e)=>return e.into_response()};
    match sqlx::query("SELECT id,matric_number,full_name,email,department,programme,level,role,must_change_password,privacy_settings FROM cp_students WHERE id=$1 AND is_active=true").bind(Uuid::parse_str(&c.sub).unwrap()).fetch_optional(&s.db).await {
        Ok(Some(r))=>Json(json!({"student":{"id":r.get::<Uuid,_>("id"),"matric_number":r.get::<String,_>("matric_number"),"full_name":r.get::<String,_>("full_name"),"email":r.get::<Option<String>,_>("email"),"department":r.get::<String,_>("department"),"programme":r.get::<Option<String>,_>("programme"),"level":r.get::<Option<String>,_>("level"),"role":r.get::<String,_>("role"),"must_change_password":r.get::<bool,_>("must_change_password"),"privacy_settings":r.get::<Value,_>("privacy_settings")}})).into_response(),
        Ok(None)=>response_error(StatusCode::UNAUTHORIZED,"Student account unavailable").into_response(),
        Err(_)=>response_error(StatusCode::INTERNAL_SERVER_ERROR,"Unable to load profile").into_response()
    }
}
async fn change_password(State(s):State<AppState>,headers:HeaderMap,Json(input):Json<ChangePassword>)->impl IntoResponse {
    let c=match bearer(&headers,&s.jwt_secret,&s.db).await{Ok(c)=>c,Err(e)=>return e.into_response()};
    if input.new_password.len()<12 { return response_error(StatusCode::BAD_REQUEST,"New password must contain at least 12 characters").into_response(); }
    let id=match Uuid::parse_str(&c.sub){Ok(v)=>v,Err(_)=>return response_error(StatusCode::UNAUTHORIZED,"Invalid session").into_response()};
    let row=match sqlx::query("SELECT password_hash FROM cp_students WHERE id=$1 AND is_active=true").bind(id).fetch_optional(&s.db).await {Ok(Some(r))=>r, _=>return response_error(StatusCode::UNAUTHORIZED,"Account unavailable").into_response()};
    if !verify_password(&input.current_password,&row.get::<String,_>("password_hash")) {return response_error(StatusCode::UNAUTHORIZED,"Current password is incorrect").into_response()}
    let hash=match hash_password(&input.new_password){Ok(h)=>h,Err(_)=>return response_error(StatusCode::INTERNAL_SERVER_ERROR,"Unable to update password").into_response()};
    match sqlx::query("UPDATE cp_students SET password_hash=$1,must_change_password=false,auth_version=auth_version+1,password_changed_at=now(),updated_at=now() WHERE id=$2 RETURNING auth_version").bind(hash).bind(id).fetch_one(&s.db).await {
        Ok(row)=>{let now=Utc::now();let claims=Claims{sub:c.sub,matric:c.matric,role:c.role,must_change_password:false,auth_version:row.get("auth_version"),auth_source:c.auth_source,campus_plug_user_id:c.campus_plug_user_id,iat:now.timestamp() as usize,exp:(now+Duration::hours(12)).timestamp() as usize};match encode(&Header::default(),&claims,&EncodingKey::from_secret(s.jwt_secret.as_bytes())){Ok(token)=>Json(json!({"success":true,"access_token":token})).into_response(),Err(_)=>response_error(StatusCode::INTERNAL_SERVER_ERROR,"Password updated; sign in again").into_response()}},Err(_)=>response_error(StatusCode::INTERNAL_SERVER_ERROR,"Unable to update password").into_response()
    }
}
fn require_role(c:&Claims, allowed:&[&str])->Result<(),(StatusCode,Json<Value>)>{if c.must_change_password{return Err(response_error(StatusCode::FORBIDDEN,"Change your temporary password before continuing"))}
    if allowed.contains(&c.role.as_str()){Ok(())}else{Err(response_error(StatusCode::FORBIDDEN,"Insufficient permissions"))}}
fn require_onboarded(c:&Claims)->Result<(),(StatusCode,Json<Value>)>{if c.must_change_password{Err(response_error(StatusCode::FORBIDDEN,"Change your temporary password before continuing"))}else{Ok(())}}
async fn create_session(State(s):State<AppState>,headers:HeaderMap,Json(i):Json<CreateSession>)->impl IntoResponse{
    let c=match bearer(&headers,&s.jwt_secret,&s.db).await{Ok(c)=>c,Err(e)=>return e.into_response()};if let Err(e)=require_role(&c,&["department_admin","course_rep","assistant_course_rep","class_governor"]){return e.into_response()}
    if i.ends_at<=i.starts_at || i.title.trim().is_empty() || i.course_code.trim().is_empty(){return response_error(StatusCode::BAD_REQUEST,"Valid title, course code and time range are required").into_response()}
    let id=Uuid::new_v4();match sqlx::query("INSERT INTO cp_attendance_sessions(id,department,course_code,title,starts_at,ends_at,venue,created_by,status) SELECT $1,department,$2,$3,$4,$5,$6,$7,'scheduled' FROM cp_students WHERE id=$7").bind(id).bind(i.course_code.to_uppercase()).bind(i.title.trim()).bind(i.starts_at).bind(i.ends_at).bind(i.venue).bind(Uuid::parse_str(&c.sub).unwrap()).execute(&s.db).await{
        Ok(_)=>{let _=sqlx::query("INSERT INTO cp_attendance_exports(session_id,requested_by,recipient_email,available_at) SELECT $1,st.id,st.email,$2 FROM cp_students st WHERE st.id=$3 AND st.email IS NOT NULL ON CONFLICT(session_id,recipient_email) DO NOTHING").bind(id).bind(i.ends_at+Duration::hours(2)).bind(Uuid::parse_str(&c.sub).unwrap()).execute(&s.db).await;(StatusCode::CREATED,Json(json!({"id":id,"status":"scheduled","attendance_email_queued":true}))).into_response()},Err(_)=>response_error(StatusCode::INTERNAL_SERVER_ERROR,"Unable to schedule class").into_response()
    }
}
async fn list_sessions(State(s):State<AppState>,headers:HeaderMap)->impl IntoResponse{
    let c=match bearer(&headers,&s.jwt_secret,&s.db).await{Ok(c)=>c,Err(e)=>return e.into_response()};if let Err(e)=require_onboarded(&c){return e.into_response()}
    match sqlx::query("SELECT a.id,a.course_code,a.title,a.starts_at,a.ends_at,a.venue,a.status,r.status AS attendance_status,r.checked_in_at FROM cp_attendance_sessions a LEFT JOIN cp_attendance_records r ON r.session_id=a.id AND r.student_id=$1 WHERE a.department=(SELECT department FROM cp_students WHERE id=$1) ORDER BY a.starts_at DESC LIMIT 100").bind(Uuid::parse_str(&c.sub).unwrap()).fetch_all(&s.db).await{
        Ok(rows)=>Json(json!({"sessions":rows.iter().map(|r|json!({"id":r.get::<Uuid,_>("id"),"course_code":r.get::<String,_>("course_code"),"title":r.get::<String,_>("title"),"starts_at":r.get::<chrono::DateTime<Utc>,_>("starts_at"),"ends_at":r.get::<chrono::DateTime<Utc>,_>("ends_at"),"venue":r.get::<Option<String>,_>("venue"),"status":r.get::<String,_>("status"),"attendance_status":r.get::<Option<String>,_>("attendance_status"),"checked_in_at":r.get::<Option<chrono::DateTime<Utc>>,_>("checked_in_at")})).collect::<Vec<_>>()})).into_response(),
        Err(_)=>response_error(StatusCode::INTERNAL_SERVER_ERROR,"Unable to load attendance sessions").into_response()
    }
}
async fn attendance_challenge(State(s):State<AppState>,headers:HeaderMap,Json(input):Json<serde_json::Value>)->impl IntoResponse{
    let c=match bearer(&headers,&s.jwt_secret,&s.db).await{Ok(c)=>c,Err(e)=>return e.into_response()};if let Err(e)=require_onboarded(&c){return e.into_response()}
    let session_id=match input.get("session_id").and_then(Value::as_str).and_then(|v|Uuid::parse_str(v).ok()){Some(v)=>v,None=>return response_error(StatusCode::BAD_REQUEST,"Valid session_id is required").into_response()};
    let belongs=sqlx::query("SELECT 1 FROM cp_attendance_sessions a JOIN cp_students st ON st.department=a.department WHERE a.id=$1 AND st.id=$2 AND a.status='scheduled' AND now() BETWEEN a.starts_at-interval '10 minutes' AND a.ends_at").bind(session_id).bind(Uuid::parse_str(&c.sub).unwrap()).fetch_optional(&s.db).await;
    if !matches!(belongs,Ok(Some(_))){return response_error(StatusCode::NOT_FOUND,"Attendance session is unavailable").into_response()}
    let student_id=Uuid::parse_str(&c.sub).unwrap();let recent=sqlx::query("SELECT count(*) AS n FROM cp_attendance_challenges WHERE student_id=$1 AND created_at>now()-interval '5 minutes'").bind(student_id).fetch_one(&s.db).await;let count=recent.ok().map(|r|r.get::<i64,_>("n")).unwrap_or(99);if count>=3{return response_error(StatusCode::TOO_MANY_REQUESTS,"Too many attendance attempts. Wait a few minutes.").into_response()}
    let mut bytes=[0u8;32];OsRng.fill_bytes(&mut bytes);let token=bytes.iter().map(|b|format!("{b:02x}")).collect::<String>();let id=Uuid::new_v4();
    let inserted=sqlx::query("INSERT INTO cp_attendance_challenges(id,session_id,student_id,token_hash,expires_at) VALUES($1,$2,$3,encode(digest($4,'sha256'),'hex'),now()+interval '90 seconds')").bind(id).bind(session_id).bind(student_id).bind(&token).execute(&s.db).await;
    match inserted{Ok(_)=>Json(json!({"challenge_id":id,"nonce":token,"expires_in":90})).into_response(),Err(_)=>response_error(StatusCode::INTERNAL_SERVER_ERROR,"Unable to issue attendance challenge").into_response()}
}
async fn checkin(State(s):State<AppState>,headers:HeaderMap,Json(i):Json<CheckIn>)->impl IntoResponse{
    let c=match bearer(&headers,&s.jwt_secret,&s.db).await{Ok(c)=>c,Err(e)=>return e.into_response()};if let Err(e)=require_onboarded(&c){return e.into_response()}
    if i.nonce.len()<24 || i.nonce.len()>160{return response_error(StatusCode::BAD_REQUEST,"Invalid attendance proof").into_response()}
    let id=Uuid::parse_str(&c.sub).unwrap();
    let result=sqlx::query("WITH claimed AS (UPDATE cp_attendance_challenges SET consumed_at=now() WHERE id=$3 AND session_id=$1 AND student_id=$2 AND token_hash=encode(digest($4,'sha256'),'hex') AND consumed_at IS NULL AND expires_at>now() RETURNING session_id) INSERT INTO cp_attendance_records(session_id,student_id,challenge_id,proof_hash,status) SELECT c.session_id,$2,$3,encode(digest($4,'sha256'),'hex'),'present' FROM claimed c JOIN cp_attendance_sessions s ON s.id=c.session_id JOIN cp_students st ON st.id=$2 AND st.department=s.department WHERE s.status='scheduled' AND now() BETWEEN s.starts_at-interval '10 minutes' AND s.ends_at ON CONFLICT(session_id,student_id) DO NOTHING")
        .bind(i.session_id).bind(id).bind(i.challenge_id).bind(&i.nonce).execute(&s.db).await;
    match result {Ok(r) if r.rows_affected()==1=>Json(json!({"success":true,"status":"present"})).into_response(),Ok(_)=>response_error(StatusCode::CONFLICT,"Already checked in, session closed, or invalid session").into_response(),Err(_)=>response_error(StatusCode::BAD_REQUEST,"Attendance check-in could not be accepted").into_response()}
}
async fn list_posts(State(s):State<AppState>,headers:HeaderMap)->impl IntoResponse{
    let c=match bearer(&headers,&s.jwt_secret,&s.db).await{Ok(c)=>c,Err(e)=>return e.into_response()};if let Err(e)=require_onboarded(&c){return e.into_response()}
    match sqlx::query("SELECT p.id,p.kind,p.title,p.body,p.category,p.source_url,p.created_at,p.author_id,st.full_name AS author_name FROM cp_department_posts p JOIN cp_students st ON st.id=p.author_id WHERE p.department=(SELECT department FROM cp_students WHERE id=$1) AND p.status='published' ORDER BY p.created_at DESC LIMIT 100").bind(Uuid::parse_str(&c.sub).unwrap()).fetch_all(&s.db).await{
        Ok(rows)=>Json(json!({"posts":rows.iter().map(|r|json!({"id":r.get::<Uuid,_>("id"),"kind":r.get::<String,_>("kind"),"title":r.get::<String,_>("title"),"body":r.get::<String,_>("body"),"category":r.get::<Option<String>,_>("category"),"source_url":r.get::<Option<String>,_>("source_url"),"created_at":r.get::<chrono::DateTime<Utc>,_>("created_at"),"author_name":if c.role=="department_admin"{"Student".to_string()}else{r.get::<String,_>("author_name")}})).collect::<Vec<_>>()})).into_response(),
        Err(_)=>response_error(StatusCode::INTERNAL_SERVER_ERROR,"Unable to load department feed").into_response()
    }
}
async fn create_post(State(s):State<AppState>,headers:HeaderMap,Json(i):Json<CreatePost>)->impl IntoResponse{
    let c=match bearer(&headers,&s.jwt_secret,&s.db).await{Ok(c)=>c,Err(e)=>return e.into_response()};if let Err(e)=require_onboarded(&c){return e.into_response()}
    if !["news","assignment","test_topic","student_update","rumour","resource","alert"].contains(&i.kind.as_str()) || i.title.trim().is_empty() || i.body.trim().is_empty(){return response_error(StatusCode::BAD_REQUEST,"Invalid post type, title or content").into_response()}
    if ["news","assignment","test_topic","alert","resource"].contains(&i.kind.as_str()) && require_role(&c,&["department_admin","course_rep","assistant_course_rep","class_governor"]).is_err(){return response_error(StatusCode::FORBIDDEN,"Only authorised department staff can publish this content").into_response()}
    let id=Uuid::new_v4();let result=sqlx::query("INSERT INTO cp_department_posts(id,department,author_id,kind,title,body,category,source_url,status) SELECT $1,department,$2,$3,$4,$5,$6,$7,'published' FROM cp_students WHERE id=$2").bind(id).bind(Uuid::parse_str(&c.sub).unwrap()).bind(i.kind).bind(i.title.trim()).bind(i.body.trim()).bind(i.category).bind(i.source_url).execute(&s.db).await;
    match result{Ok(_)=>(StatusCode::CREATED,Json(json!({"id":id}))).into_response(),Err(_)=>response_error(StatusCode::INTERNAL_SERVER_ERROR,"Unable to publish post").into_response()}
}
async fn report(State(s):State<AppState>,headers:HeaderMap,Json(i):Json<CreateReport>)->impl IntoResponse{
    let c=match bearer(&headers,&s.jwt_secret,&s.db).await{Ok(c)=>c,Err(e)=>return e.into_response()};if let Err(e)=require_onboarded(&c){return e.into_response()}
    if i.reason.trim().len()<3 || !["post","message","resource","student"].contains(&i.target_type.as_str()){return response_error(StatusCode::BAD_REQUEST,"Select a valid target and report reason").into_response()}
    match sqlx::query("INSERT INTO cp_reports(reporter_id,target_type,target_id,reason,details) VALUES($1,$2,$3,$4,$5)").bind(Uuid::parse_str(&c.sub).unwrap()).bind(i.target_type).bind(i.target_id).bind(i.reason.trim()).bind(i.details).execute(&s.db).await{
        Ok(_)=>(StatusCode::CREATED,Json(json!({"success":true}))).into_response(),Err(_)=>response_error(StatusCode::INTERNAL_SERVER_ERROR,"Unable to submit report").into_response()
    }
}

async fn create_request(State(s):State<AppState>,headers:HeaderMap,Json(i):Json<CreateRequest>)->impl IntoResponse{
 let c=match bearer(&headers,&s.jwt_secret,&s.db).await{Ok(c)=>c,Err(e)=>return e.into_response()};
 if let Err(e)=require_onboarded(&c){return e.into_response()}
 let category=i.category.trim();let subject=i.subject.trim();let description=i.description.trim();
 if !["account","registration","course","attendance","academic","other"].contains(&category)||subject.len()<5||subject.len()>120||description.len()<10||description.len()>4000{return response_error(StatusCode::BAD_REQUEST,"Choose a valid category and provide a subject and description").into_response()}
 let id=Uuid::new_v4();
 match sqlx::query("INSERT INTO cp_department_requests(id,requester_id,department,category,subject,description) SELECT $1,id,department,$2,$3,$4 FROM cp_students WHERE id=$5 AND is_active=true").bind(id).bind(category).bind(subject).bind(description).bind(Uuid::parse_str(&c.sub).unwrap()).execute(&s.db).await{
  Ok(r) if r.rows_affected()==1=>(StatusCode::CREATED,Json(json!({"id":id,"status":"open"}))).into_response(),
  Ok(_)=>response_error(StatusCode::UNAUTHORIZED,"Account unavailable").into_response(),
  Err(_)=>response_error(StatusCode::INTERNAL_SERVER_ERROR,"Unable to submit request").into_response()
 }
}
async fn my_requests(State(s):State<AppState>,headers:HeaderMap)->impl IntoResponse{
 let c=match bearer(&headers,&s.jwt_secret,&s.db).await{Ok(c)=>c,Err(e)=>return e.into_response()};if let Err(e)=require_onboarded(&c){return e.into_response()}
 match sqlx::query("SELECT id,category,subject,description,status,response,created_at,updated_at FROM cp_department_requests WHERE requester_id=$1 ORDER BY created_at DESC LIMIT 100").bind(Uuid::parse_str(&c.sub).unwrap()).fetch_all(&s.db).await{
  Ok(rows)=>Json(json!({"requests":rows.iter().map(|r|json!({"id":r.get::<Uuid,_>("id"),"category":r.get::<String,_>("category"),"subject":r.get::<String,_>("subject"),"description":r.get::<String,_>("description"),"status":r.get::<String,_>("status"),"response":r.get::<Option<String>,_>("response"),"created_at":r.get::<chrono::DateTime<Utc>,_>("created_at"),"updated_at":r.get::<chrono::DateTime<Utc>,_>("updated_at")})).collect::<Vec<_>>()})).into_response(),
  Err(_)=>response_error(StatusCode::INTERNAL_SERVER_ERROR,"Unable to load your requests").into_response()
 }
}
async fn admin_requests(State(s):State<AppState>,headers:HeaderMap)->impl IntoResponse{
 let c=match bearer(&headers,&s.jwt_secret,&s.db).await{Ok(c)=>c,Err(e)=>return e.into_response()};if let Err(e)=require_role(&c,&["department_admin"]){return e.into_response()}
 match sqlx::query("SELECT id,category,subject,description,status,response,created_at,updated_at FROM cp_department_requests WHERE department=(SELECT department FROM cp_students WHERE id=$1) ORDER BY created_at DESC LIMIT 200").bind(Uuid::parse_str(&c.sub).unwrap()).fetch_all(&s.db).await{
  Ok(rows)=>Json(json!({"requests":rows.iter().map(|r|json!({"id":r.get::<Uuid,_>("id"),"category":r.get::<String,_>("category"),"subject":r.get::<String,_>("subject"),"description":r.get::<String,_>("description"),"status":r.get::<String,_>("status"),"response":r.get::<Option<String>,_>("response"),"created_at":r.get::<chrono::DateTime<Utc>,_>("created_at"),"updated_at":r.get::<chrono::DateTime<Utc>,_>("updated_at")})).collect::<Vec<_>>()})).into_response(),
  Err(_)=>response_error(StatusCode::INTERNAL_SERVER_ERROR,"Unable to load requests").into_response()
 }
}
async fn review_request(State(s):State<AppState>,headers:HeaderMap,Path(id):Path<Uuid>,Json(i):Json<ReviewRequest>)->impl IntoResponse{
 let c=match bearer(&headers,&s.jwt_secret,&s.db).await{Ok(c)=>c,Err(e)=>return e.into_response()};if let Err(e)=require_role(&c,&["department_admin"]){return e.into_response()}
 if !["reviewing","approved","rejected","closed"].contains(&i.status.as_str())||i.response.as_ref().is_some_and(|v|v.len()>4000){return response_error(StatusCode::BAD_REQUEST,"Invalid request status or response").into_response()}
 match sqlx::query("UPDATE cp_department_requests SET status=$1,response=$2,reviewed_by=$3,reviewed_at=now(),updated_at=now() WHERE id=$4 AND department=(SELECT department FROM cp_students WHERE id=$3)").bind(i.status).bind(i.response).bind(Uuid::parse_str(&c.sub).unwrap()).bind(id).execute(&s.db).await{
  Ok(r) if r.rows_affected()==1=>Json(json!({"success":true})).into_response(),
  Ok(_)=>response_error(StatusCode::NOT_FOUND,"Request not found").into_response(),
  Err(_)=>response_error(StatusCode::INTERNAL_SERVER_ERROR,"Unable to update request").into_response()
 }
}
async fn bulk_import_students(State(s):State<AppState>,headers:HeaderMap,Json(items):Json<Vec<BulkImportStudent>>)->impl IntoResponse{
 let c=match bearer(&headers,&s.jwt_secret,&s.db).await{Ok(c)=>c,Err(e)=>return e.into_response()};if let Err(e)=require_onboarded(&c){return e.into_response()}if let Err(e)=require_role(&c,&["department_admin"]){return e.into_response()}
 if items.is_empty()||items.len()>100{return response_error(StatusCode::BAD_REQUEST,"Submit between 1 and 100 student records").into_response()}
 let department=match sqlx::query("SELECT department FROM cp_students WHERE id=$1").bind(Uuid::parse_str(&c.sub).unwrap()).fetch_one(&s.db).await{Ok(r)=>r.get::<String,_>("department"),Err(_)=>return response_error(StatusCode::UNAUTHORIZED,"Administrator account unavailable").into_response()};
 let mut tx=match s.db.begin().await{Ok(t)=>t,Err(_)=>return response_error(StatusCode::INTERNAL_SERVER_ERROR,"Unable to start import").into_response()};
 let mut created=0u64;let mut skipped=0u64;
 for item in items{
  let matric=item.matric_number.trim().to_uppercase();let surname=item.surname.trim().to_lowercase();let name=item.full_name.trim();
  if matric.is_empty()||surname.len()<2||name.len()<2||name.len()>160{let _=tx.rollback().await;return response_error(StatusCode::BAD_REQUEST,"One or more student records are invalid; no records were imported").into_response()}
  let hash=match hash_password(&surname){Ok(v)=>v,Err(_)=>{let _=tx.rollback().await;return response_error(StatusCode::INTERNAL_SERVER_ERROR,"Unable to prepare student credentials").into_response()}};
  match sqlx::query("INSERT INTO cp_students(matric_number,full_name,email,department,programme,level,password_hash,must_change_password,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,true,$8) ON CONFLICT(matric_number) DO NOTHING")
   .bind(matric).bind(name).bind(item.email).bind(&department).bind(item.programme).bind(item.level).bind(hash).bind(Uuid::parse_str(&c.sub).unwrap()).execute(&mut *tx).await{
    Ok(r) if r.rows_affected()==1=>created+=1,Ok(_)=>skipped+=1,Err(_)=>{let _=tx.rollback().await;return response_error(StatusCode::INTERNAL_SERVER_ERROR,"Import failed; transaction rolled back").into_response()}
   }
 }
 if tx.commit().await.is_err(){return response_error(StatusCode::INTERNAL_SERVER_ERROR,"Unable to commit student import").into_response()}
 (StatusCode::CREATED,Json(json!({"created":created,"skipped_existing":skipped,"total_processed":created+skipped,"student_details_returned":false}))).into_response()
}

async fn import_student(State(s):State<AppState>,headers:HeaderMap,Json(i):Json<ImportStudent>)->impl IntoResponse{
    let c=match bearer(&headers,&s.jwt_secret,&s.db).await{Ok(c)=>c,Err(e)=>return e.into_response()};if let Err(e)=require_onboarded(&c){return e.into_response()}if let Err(e)=require_role(&c,&["department_admin"]){return e.into_response()}
    let matric=i.matric_number.trim().to_uppercase();let surname=i.surname.trim().to_lowercase();
    if matric.is_empty()||surname.len()<2||i.full_name.trim().is_empty(){return response_error(StatusCode::BAD_REQUEST,"Student record is incomplete").into_response()}
    let admin_id=match Uuid::parse_str(&c.sub){Ok(v)=>v,Err(_)=>return response_error(StatusCode::UNAUTHORIZED,"Invalid session").into_response()};
    let department=match sqlx::query("SELECT department FROM cp_students WHERE id=$1 AND is_active=true").bind(admin_id).fetch_optional(&s.db).await{Ok(Some(row))=>row.get::<String,_>("department"),_=>return response_error(StatusCode::UNAUTHORIZED,"Administrator account unavailable").into_response()};
    let hash=match hash_password(&surname){Ok(h)=>h,Err(_)=>return response_error(StatusCode::INTERNAL_SERVER_ERROR,"Unable to prepare account").into_response()};
    match sqlx::query("INSERT INTO cp_students(matric_number,full_name,email,department,programme,level,password_hash,must_change_password,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,true,$8) ON CONFLICT(matric_number) DO NOTHING")
        .bind(matric).bind(i.full_name.trim()).bind(i.email).bind(department).bind(i.programme).bind(i.level).bind(hash).bind(admin_id).execute(&s.db).await{
        Ok(result) if result.rows_affected()==1=>(StatusCode::CREATED,Json(json!({"success":true,"must_change_password":true}))).into_response(),
        Ok(_)=>response_error(StatusCode::CONFLICT,"A student with this matric number already exists; existing accounts were not changed").into_response(),
        Err(_)=>response_error(StatusCode::INTERNAL_SERVER_ERROR,"Unable to import student").into_response()
    }
}
async fn create_resource(State(s):State<AppState>,headers:HeaderMap,Json(i):Json<CreateResource>)->impl IntoResponse{
 let c=match bearer(&headers,&s.jwt_secret,&s.db).await{Ok(c)=>c,Err(e)=>return e.into_response()};if let Err(e)=require_role(&c,&["department_admin","course_rep","assistant_course_rep","class_governor"]){return e.into_response()}
 if i.title.trim().is_empty()||i.url.trim().is_empty()||!["drive","pdf","slides","document","video","other"].contains(&i.kind.as_str())||!(i.url.starts_with("https://")||i.url.starts_with("http://")){return response_error(StatusCode::BAD_REQUEST,"Provide a title, valid URL and resource type").into_response()}
 let id=Uuid::new_v4();match sqlx::query("INSERT INTO cp_resources(id,department,title,url,kind,uploaded_by) SELECT $1,department,$2,$3,$4,id FROM cp_students WHERE id=$5").bind(id).bind(i.title.trim()).bind(i.url.trim()).bind(i.kind).bind(Uuid::parse_str(&c.sub).unwrap()).execute(&s.db).await{Ok(_)=>(StatusCode::CREATED,Json(json!({"id":id}))).into_response(),Err(_)=>response_error(StatusCode::INTERNAL_SERVER_ERROR,"Unable to save resource").into_response()}
}
async fn list_reports(State(s):State<AppState>,headers:HeaderMap)->impl IntoResponse{
 let c=match bearer(&headers,&s.jwt_secret,&s.db).await{Ok(c)=>c,Err(e)=>return e.into_response()};if let Err(e)=require_role(&c,&["department_admin"]){return e.into_response()}
 match sqlx::query("SELECT r.id,r.target_type,r.target_id,r.reason,r.details,r.status,r.created_at FROM cp_reports r WHERE r.reporter_id IN (SELECT id FROM cp_students WHERE department=(SELECT department FROM cp_students WHERE id=$1)) ORDER BY r.created_at DESC LIMIT 200").bind(Uuid::parse_str(&c.sub).unwrap()).fetch_all(&s.db).await{Ok(rows)=>Json(json!({"reports":rows.iter().map(|r|json!({"id":r.get::<Uuid,_>("id"),"target_type":r.get::<String,_>("target_type"),"target_id":r.get::<Uuid,_>("target_id"),"reason":r.get::<String,_>("reason"),"details":r.get::<Option<String>,_>("details"),"status":r.get::<String,_>("status"),"created_at":r.get::<chrono::DateTime<Utc>,_>("created_at")})).collect::<Vec<_>>()})).into_response(),Err(_)=>response_error(StatusCode::INTERNAL_SERVER_ERROR,"Unable to load reports").into_response()}
}
async fn review_report(State(s):State<AppState>,headers:HeaderMap,Path(id):Path<Uuid>,Json(i):Json<ReviewReport>)->impl IntoResponse{
 let c=match bearer(&headers,&s.jwt_secret,&s.db).await{Ok(c)=>c,Err(e)=>return e.into_response()};if let Err(e)=require_role(&c,&["department_admin"]){return e.into_response()}
 if !["reviewing","resolved","dismissed"].contains(&i.status.as_str()){return response_error(StatusCode::BAD_REQUEST,"Invalid report status").into_response()}
 match sqlx::query("UPDATE cp_reports SET status=$1,reviewed_by=$2,reviewed_at=now() WHERE id=$3 AND reporter_id IN (SELECT id FROM cp_students WHERE department=(SELECT department FROM cp_students WHERE id=$2))").bind(i.status).bind(Uuid::parse_str(&c.sub).unwrap()).bind(id).execute(&s.db).await{Ok(r) if r.rows_affected()==1=>Json(json!({"success":true})).into_response(),Ok(_)=>response_error(StatusCode::NOT_FOUND,"Report not found").into_response(),Err(_)=>response_error(StatusCode::INTERNAL_SERVER_ERROR,"Unable to review report").into_response()}
}
async fn set_student_role(State(s):State<AppState>,headers:HeaderMap,Path(id):Path<Uuid>,Json(i):Json<RoleChange>)->impl IntoResponse{
 let c=match bearer(&headers,&s.jwt_secret,&s.db).await{Ok(c)=>c,Err(e)=>return e.into_response()};if let Err(e)=require_role(&c,&["department_admin"]){return e.into_response()}
 if !["student","course_rep","assistant_course_rep","class_governor"].contains(&i.role.as_str()){return response_error(StatusCode::BAD_REQUEST,"Invalid departmental role").into_response()}
 match sqlx::query("UPDATE cp_students target SET role=$1,auth_version=auth_version+1,updated_at=now() WHERE target.id=$2 AND target.department=(SELECT department FROM cp_students WHERE id=$3) AND target.id<>$3 AND target.is_active=true").bind(i.role).bind(id).bind(Uuid::parse_str(&c.sub).unwrap()).execute(&s.db).await{Ok(r) if r.rows_affected()==1=>Json(json!({"success":true})).into_response(),Ok(_)=>response_error(StatusCode::NOT_FOUND,"Student not found in your department").into_response(),Err(_)=>response_error(StatusCode::INTERNAL_SERVER_ERROR,"Unable to update role").into_response()}
}
async fn set_student_role_by_matric(State(s):State<AppState>,headers:HeaderMap,Json(i):Json<RoleChangeByMatric>)->impl IntoResponse{
 let c=match bearer(&headers,&s.jwt_secret,&s.db).await{Ok(c)=>c,Err(e)=>return e.into_response()};
 if let Err(e)=require_role(&c,&["department_admin"]){return e.into_response()}
 let matric=i.matric_number.trim().to_uppercase();
 if matric.len()<5||matric.len()>32||!is_assignable_department_role(&i.role){
  return response_error(StatusCode::BAD_REQUEST,"Provide a valid matric number and assignable departmental role").into_response()
 }
 let admin_id=match Uuid::parse_str(&c.sub){Ok(v)=>v,Err(_)=>return response_error(StatusCode::UNAUTHORIZED,"Invalid session").into_response()};
 match sqlx::query("UPDATE cp_students target SET role=$1,auth_version=auth_version+1,updated_at=now() FROM cp_students admin WHERE admin.id=$3 AND target.matric_number=$2 AND target.department=admin.department AND target.id<>admin.id AND target.is_active=true")
  .bind(i.role).bind(matric).bind(admin_id).execute(&s.db).await{
   Ok(r) if r.rows_affected()==1=>Json(json!({"success":true,"sessions_revoked":true})).into_response(),
   Ok(_)=>response_error(StatusCode::NOT_FOUND,"Active student not found in your department").into_response(),
   Err(_)=>response_error(StatusCode::INTERNAL_SERVER_ERROR,"Unable to update student role").into_response()
 }
}
async fn attendance_export(State(s):State<AppState>,headers:HeaderMap,Path(id):Path<Uuid>)->impl IntoResponse{
 let c=match bearer(&headers,&s.jwt_secret,&s.db).await{Ok(c)=>c,Err(e)=>return e.into_response()};if let Err(e)=require_role(&c,&["department_admin","course_rep","assistant_course_rep","class_governor"]){return e.into_response()}
 let session=sqlx::query("SELECT title,course_code,starts_at,ends_at,created_by FROM cp_attendance_sessions WHERE id=$1 AND department=(SELECT department FROM cp_students WHERE id=$2)").bind(id).bind(Uuid::parse_str(&c.sub).unwrap()).fetch_optional(&s.db).await;
 let session=match session{Ok(Some(v))=>v,Ok(None)=>return response_error(StatusCode::NOT_FOUND,"Session not found").into_response(),Err(_)=>return response_error(StatusCode::INTERNAL_SERVER_ERROR,"Unable to export attendance").into_response()};
 if c.role!="department_admin" && !can_export_session_register(&c.role,&session.get::<Uuid,_>("created_by").to_string(),&c.sub) { return response_error(StatusCode::FORBIDDEN,"You can export attendance only for sessions you created").into_response(); }
 if c.role=="department_admin" {
  let counts=match sqlx::query("SELECT COALESCE(r.status,'absent') AS status,count(*)::bigint AS total FROM cp_students st JOIN cp_attendance_sessions sess ON sess.department=st.department LEFT JOIN cp_attendance_records r ON r.student_id=st.id AND r.session_id=sess.id WHERE sess.id=$1 GROUP BY COALESCE(r.status,'absent') ORDER BY status").bind(id).fetch_all(&s.db).await{Ok(v)=>v,Err(_)=>return response_error(StatusCode::INTERNAL_SERVER_ERROR,"Unable to export attendance summary").into_response()};
  let mut out=format!("CAMPUS PLUG ATTENDANCE SUMMARY\\n{} ({})\\n{} - {}\\n\\nSTATUS | TOTAL\\n",session.get::<String,_>("title"),session.get::<String,_>("course_code"),session.get::<chrono::DateTime<Utc>,_>("starts_at"),session.get::<chrono::DateTime<Utc>,_>("ends_at"));
  for row in counts{out.push_str(&format!("{} | {}\\n",row.get::<String,_>("status"),row.get::<i64,_>("total")));}
  return (StatusCode::OK,[(header::CONTENT_TYPE,"text/plain; charset=utf-8")],out).into_response()
 }
 let rows=match sqlx::query("SELECT st.full_name,st.matric_number,COALESCE(r.status,'absent') AS status,r.checked_in_at FROM cp_students st JOIN cp_attendance_sessions sess ON sess.department=st.department LEFT JOIN cp_attendance_records r ON r.student_id=st.id AND r.session_id=sess.id WHERE sess.id=$1 ORDER BY st.matric_number").bind(id).fetch_all(&s.db).await{Ok(v)=>v,Err(_)=>return response_error(StatusCode::INTERNAL_SERVER_ERROR,"Unable to export attendance").into_response()};
 let mut out=format!("CAMPUS PLUG ATTENDANCE LOG\n{} ({})\n{} - {}\n\nFULL NAME | MATRIC NUMBER | STATUS | CHECKED IN\n",session.get::<String,_>("title"),session.get::<String,_>("course_code"),session.get::<chrono::DateTime<Utc>,_>("starts_at"),session.get::<chrono::DateTime<Utc>,_>("ends_at"));
 for row in rows{out.push_str(&format!("{} | {} | {} | {}\n",row.get::<String,_>("full_name"),row.get::<String,_>("matric_number"),row.get::<String,_>("status"),row.get::<Option<chrono::DateTime<Utc>>,_>("checked_in_at").map(|v|v.to_rfc3339()).unwrap_or_else(||"-".into())));}
 (StatusCode::OK,[(header::CONTENT_TYPE,"text/plain; charset=utf-8")],out).into_response()
}
async fn list_messages(State(s):State<AppState>,headers:HeaderMap)->impl IntoResponse{
 let c=match bearer(&headers,&s.jwt_secret,&s.db).await{Ok(c)=>c,Err(e)=>return e.into_response()};if let Err(e)=require_onboarded(&c){return e.into_response()}
 match sqlx::query("SELECT m.id,m.body,m.media_url,m.created_at,st.full_name FROM cp_messages m JOIN cp_students st ON st.id=m.author_id WHERE m.department=(SELECT department FROM cp_students WHERE id=$1) AND m.status='published' ORDER BY m.created_at DESC LIMIT 150").bind(Uuid::parse_str(&c.sub).unwrap()).fetch_all(&s.db).await{Ok(rows)=>Json(json!({"messages":rows.iter().map(|r|json!({"id":r.get::<Uuid,_>("id"),"body":r.get::<String,_>("body"),"media_url":r.get::<Option<String>,_>("media_url"),"created_at":r.get::<chrono::DateTime<Utc>,_>("created_at"),"author_name":if c.role=="department_admin"{"Student".to_string()}else{r.get::<String,_>("full_name")}})).collect::<Vec<_>>()})).into_response(),Err(_)=>response_error(StatusCode::INTERNAL_SERVER_ERROR,"Unable to load department chat").into_response()}
}
async fn create_message(State(s):State<AppState>,headers:HeaderMap,Json(i):Json<CreateMessage>)->impl IntoResponse{
 let c=match bearer(&headers,&s.jwt_secret,&s.db).await{Ok(c)=>c,Err(e)=>return e.into_response()};if let Err(e)=require_onboarded(&c){return e.into_response()}
 let body=i.body.trim();let media=i.media_url.as_deref().map(str::trim).filter(|v|!v.is_empty());
 if body.len()>5000|| (body.is_empty()&&media.is_none()) || media.is_some_and(|v|!v.starts_with("https://")){return response_error(StatusCode::BAD_REQUEST,"Message must contain text or a secure media URL").into_response()}
 let id=Uuid::new_v4();match sqlx::query("INSERT INTO cp_messages(id,department,author_id,body,media_url) SELECT $1,department,id,$2,$3 FROM cp_students WHERE id=$4").bind(id).bind(body).bind(media).bind(Uuid::parse_str(&c.sub).unwrap()).execute(&s.db).await{Ok(_)=>(StatusCode::CREATED,Json(json!({"id":id}))).into_response(),Err(_)=>response_error(StatusCode::INTERNAL_SERVER_ERROR,"Unable to send message").into_response()}
}
async fn update_privacy(State(s):State<AppState>,headers:HeaderMap,Json(i):Json<PrivacyUpdate>)->impl IntoResponse{
 let c=match bearer(&headers,&s.jwt_secret,&s.db).await{Ok(c)=>c,Err(e)=>return e.into_response()};
 match sqlx::query("UPDATE cp_students SET privacy_settings=jsonb_build_object('show_email',$1,'show_level',$2),updated_at=now() WHERE id=$3").bind(i.show_email).bind(i.show_level).bind(Uuid::parse_str(&c.sub).unwrap()).execute(&s.db).await{Ok(_)=>Json(json!({"success":true})).into_response(),Err(_)=>response_error(StatusCode::INTERNAL_SERVER_ERROR,"Unable to update privacy settings").into_response()}
}
async fn routes(State(s):State<AppState>,headers:HeaderMap)->impl IntoResponse{
    let c=match bearer(&headers,&s.jwt_secret,&s.db).await{Ok(c)=>c,Err(e)=>return e.into_response()};if let Err(e)=require_onboarded(&c){return e.into_response()}
    match sqlx::query("SELECT id,title,url,kind,created_at FROM cp_resources WHERE department=(SELECT department FROM cp_students WHERE id=$1) AND is_active=true ORDER BY created_at DESC LIMIT 100").bind(Uuid::parse_str(&c.sub).unwrap()).fetch_all(&s.db).await{
        Ok(rows)=>Json(json!({"resources":rows.iter().map(|r|json!({"id":r.get::<Uuid,_>("id"),"title":r.get::<String,_>("title"),"url":r.get::<String,_>("url"),"kind":r.get::<String,_>("kind"),"created_at":r.get::<chrono::DateTime<Utc>,_>("created_at")})).collect::<Vec<_>>()})).into_response(),
        Err(_)=>response_error(StatusCode::INTERNAL_SERVER_ERROR,"Unable to load resources").into_response()
    }
}
async fn cancel_session(State(s):State<AppState>,headers:HeaderMap,Path(id):Path<Uuid>)->impl IntoResponse{
    let c=match bearer(&headers,&s.jwt_secret,&s.db).await{Ok(c)=>c,Err(e)=>return e.into_response()};if let Err(e)=require_onboarded(&c){return e.into_response()}if let Err(e)=require_role(&c,&["department_admin","course_rep","assistant_course_rep","class_governor"]){return e.into_response()}
    match sqlx::query("UPDATE cp_attendance_sessions SET status='cancelled',updated_at=now() WHERE id=$1 AND created_by=$2 AND status='scheduled'").bind(id).bind(Uuid::parse_str(&c.sub).unwrap()).execute(&s.db).await{
        Ok(r) if r.rows_affected()==1=>Json(json!({"success":true})).into_response(),Ok(_)=>response_error(StatusCode::NOT_FOUND,"Session not found or cannot be cancelled").into_response(),Err(_)=>response_error(StatusCode::INTERNAL_SERVER_ERROR,"Unable to cancel session").into_response()
    }
}
#[tokio::main] async fn main(){
    dotenvy::dotenv().ok();tracing_subscriber::fmt().with_env_filter(env::var("RUST_LOG").unwrap_or_else(|_|"info".into())).init();
    let database_url=env::var("DATABASE_URL").or_else(|_|env::var("SUPABASE_DB_URL")).expect("DATABASE_URL or SUPABASE_DB_URL is required");
    let jwt_secret=env::var("DEPARTMENT_JWT_SECRET").expect("DEPARTMENT_JWT_SECRET is required and must be random");
    assert!(jwt_secret.len()>=32,"DEPARTMENT_JWT_SECRET must be at least 32 characters");
    let db=PgPoolOptions::new().max_connections(10).acquire_timeout(std::time::Duration::from_secs(10)).connect(&database_url).await.expect("database connection failed");
    let state=AppState{db,jwt_secret:Arc::new(jwt_secret),supabase_url:env::var("SUPABASE_URL").unwrap_or_default(),supabase_anon_key:env::var("SUPABASE_ANON_KEY").unwrap_or_default(),http:reqwest::Client::new()};
    let origin=env::var("CORS_ORIGINS").unwrap_or_else(|_|"https://michaelkage.github.io".into());
    let cors=CorsLayer::new().allow_origin(origin.split(',').filter_map(|v|v.trim().parse().ok()).collect::<Vec<_>>()).allow_methods([Method::GET,Method::POST,Method::PATCH,Method::OPTIONS]).allow_headers([header::AUTHORIZATION,header::CONTENT_TYPE]);
    let app=Router::new().route("/healthz",get(health)).route("/readyz",get(ready)).route("/api/v1/departments",get(list_departments)).route("/api/v1/auth/login",post(login)).route("/api/v1/auth/link-campus-plug",post(link_campus_plug)).route("/api/v1/auth/campus-plug",post(campus_plug_sso)).route("/api/v1/auth/integration",patch(set_campus_plug_integration)).route("/api/v1/auth/me",get(me)).route("/api/v1/auth/password",patch(change_password)).route("/api/v1/auth/privacy",patch(update_privacy)).route("/api/v1/attendance/sessions",get(list_sessions).post(create_session)).route("/api/v1/attendance/challenge",post(attendance_challenge)).route("/api/v1/attendance/check-in",post(checkin)).route("/api/v1/attendance/sessions/:id/cancel",post(cancel_session)).route("/api/v1/feed",get(list_posts).post(create_post)).route("/api/v1/chat",get(list_messages).post(create_message)).route("/api/v1/resources",get(routes).post(create_resource)).route("/api/v1/reports",post(report).get(list_reports)).route("/api/v1/reports/:id/review",patch(review_report)).route("/api/v1/admin/students/:id/role",patch(set_student_role)).route("/api/v1/admin/students/role",patch(set_student_role_by_matric)).route("/api/v1/attendance/sessions/:id/export",get(attendance_export)).route("/api/v1/admin/students",post(import_student)).route("/api/v1/admin/students/bulk",post(bulk_import_students)).route("/api/v1/requests",post(create_request)).route("/api/v1/requests/me",get(my_requests)).route("/api/v1/admin/requests",get(admin_requests)).route("/api/v1/admin/requests/:id",patch(review_request)).with_state(state).layer(RequestBodyLimitLayer::new(1024*1024)).layer(cors).layer(TraceLayer::new_for_http());
    let addr:SocketAddr=format!("0.0.0.0:{}",env::var("PORT").unwrap_or_else(|_|"10000".into())).parse().expect("invalid PORT");
    tracing::info!("department API listening on {addr}");let listener=tokio::net::TcpListener::bind(addr).await.expect("bind failed");axum::serve(listener,app).await.expect("server failed");
}

#[cfg(test)]
mod authentication_security_tests {
    use super::{auth_version_is_current, can_export_session_register, is_assignable_department_role};

    #[test]
    fn current_authentication_version_is_accepted() {
        assert!(auth_version_is_current(4, 4));
    }

    #[test]
    fn changed_authentication_version_revokes_old_sessions() {
        assert!(!auth_version_is_current(3, 4));
    }

    #[test]
    fn legacy_tokens_without_a_version_are_rejected() {
        assert!(!auth_version_is_current(0, 1));
    }

    #[test]
    fn administrator_role_cannot_be_assigned_through_student_role_management() {
        assert!(!is_assignable_department_role("department_admin"));
        assert!(is_assignable_department_role("course_rep"));
    }

    #[test]
    fn class_officers_can_export_only_sessions_they_created() {
        assert!(can_export_session_register("course_rep", "student-a", "student-a"));
        assert!(!can_export_session_register("course_rep", "student-a", "student-b"));
        assert!(!can_export_session_register("department_admin", "student-a", "student-a"));
    }
}

use reqwest::Client;
use serde_json::json;
use sqlx::{postgres::PgPoolOptions,Row};
use std::{env,time::Duration};
use tokio::time::sleep;

#[tokio::main]
async fn main()->Result<(),Box<dyn std::error::Error>>{
 dotenvy::dotenv().ok();
 let db=env::var("DATABASE_URL").or_else(|_|env::var("SUPABASE_DB_URL"))?;
 let key=env::var("RESEND_API_KEY")?;
 let from=env::var("ATTENDANCE_FROM_EMAIL")?;
 let pool=PgPoolOptions::new().max_connections(3).connect(&db).await?;
 let client=Client::new();
 loop{
  let mut tx=pool.begin().await?;
  let job=sqlx::query("SELECT e.id,e.session_id,e.recipient_email,s.title,s.course_code,s.starts_at,s.ends_at FROM cp_attendance_exports e JOIN cp_attendance_sessions s ON s.id=e.session_id WHERE e.sent_at IS NULL AND e.available_at<=now() AND e.attempts<5 ORDER BY e.available_at LIMIT 1 FOR UPDATE OF e SKIP LOCKED").fetch_optional(&mut *tx).await?;
  if let Some(j)=job{
   let id:uuid::Uuid=j.get("id");let session:uuid::Uuid=j.get("session_id");let to:String=j.get("recipient_email");
   let rows=sqlx::query("SELECT st.full_name,st.matric_number,COALESCE(r.status,'absent') AS status,r.checked_in_at FROM cp_students st JOIN cp_attendance_sessions sess ON sess.department=st.department LEFT JOIN cp_attendance_records r ON r.student_id=st.id AND r.session_id=sess.id WHERE sess.id=$1 ORDER BY st.matric_number").bind(session).fetch_all(&mut *tx).await?;
   let mut body=format!("Campus Plug attendance report\n{} ({})\n{} - {}\n\n",j.get::<String,_>("title"),j.get::<String,_>("course_code"),j.get::<chrono::DateTime<chrono::Utc>,_>("starts_at"),j.get::<chrono::DateTime<chrono::Utc>,_>("ends_at"));
   body.push_str("FULL NAME | MATRIC NUMBER | STATUS | CHECKED IN\n");
   for row in rows{body.push_str(&format!("{} | {} | {} | {}\n",row.get::<String,_>("full_name"),row.get::<String,_>("matric_number"),row.get::<String,_>("status"),row.get::<Option<chrono::DateTime<chrono::Utc>>,_>("checked_in_at").map(|v|v.to_rfc3339()).unwrap_or_else(||"-".into())));}
   let response=client.post("https://api.resend.com/emails").bearer_auth(&key).json(&json!({"from":from,"to":[to],"subject":format!("Attendance report: {}",j.get::<String,_>("title")),"text":body})).send().await?;
   if response.status().is_success(){sqlx::query("UPDATE cp_attendance_exports SET sent_at=now(),attempts=attempts+1,last_error=NULL WHERE id=$1").bind(id).execute(&mut *tx).await?;}
   else{let detail=response.text().await.unwrap_or_else(|_|"Email provider rejected request".into());sqlx::query("UPDATE cp_attendance_exports SET attempts=attempts+1,last_error=$2,available_at=now()+interval '15 minutes' WHERE id=$1").bind(id).bind(detail.chars().take(1000).collect::<String>()).execute(&mut *tx).await?;}
   tx.commit().await?;
  }else{tx.rollback().await?;sleep(Duration::from_secs(30)).await;}
 }
}

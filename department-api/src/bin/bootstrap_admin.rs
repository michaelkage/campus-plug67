use argon2::{password_hash::{PasswordHasher,SaltString},Argon2};
use rand_core::OsRng;
use sqlx::postgres::PgPoolOptions;
use std::env;

#[tokio::main]
async fn main()->Result<(),Box<dyn std::error::Error>>{
 dotenvy::dotenv().ok();
 let db=env::var("DATABASE_URL").or_else(|_|env::var("SUPABASE_DB_URL"))?;
 let matric=env::var("DEPARTMENT_ADMIN_MATRIC")?.trim().to_uppercase();
 let name=env::var("DEPARTMENT_ADMIN_NAME")?;
 let department=env::var("DEPARTMENT_ADMIN_DEPARTMENT")?;
 let password=env::var("DEPARTMENT_ADMIN_PASSWORD")?;
 if password.len()<16{return Err("Bootstrap administrator password must be at least 16 characters".into())}
 let salt=SaltString::generate(&mut OsRng);
 let hash=Argon2::default().hash_password(password.as_bytes(),&salt).map_err(|e|std::io::Error::other(e.to_string()))?.to_string();
 let pool=PgPoolOptions::new().max_connections(1).connect(&db).await?;
 sqlx::query("INSERT INTO cp_students(matric_number,full_name,department,password_hash,role,must_change_password) VALUES($1,$2,$3,$4,'department_admin',false) ON CONFLICT(matric_number) DO UPDATE SET full_name=excluded.full_name,department=excluded.department,password_hash=excluded.password_hash,role='department_admin',must_change_password=false,is_active=true,updated_at=now()")
  .bind(matric).bind(name).bind(department).bind(hash).execute(&pool).await?;
 println!("Department administrator provisioned. Credentials were not printed.");
 Ok(())
}

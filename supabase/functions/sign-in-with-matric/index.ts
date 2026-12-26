import { createClient } from "https://esm.sh/@supabase/supabase-js@2.43.4";

const url = Deno.env.get("SUPABASE_URL")!;
const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
const auth = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });

const allowedOrigins = new Set([
  "https://michaelkage.github.io",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
]);

function headers(req: Request): HeadersInit {
  const origin = req.headers.get("origin")?.replace(/\/$/, "");
  return {
    "Content-Type": "application/json",
    "Vary": "Origin",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-app-version",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    ...(origin && allowedOrigins.has(origin) ? { "Access-Control-Allow-Origin": origin } : {}),
  };
}

function reply(req: Request, body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: headers(req) });
}

async function hashKey(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: headers(req) });
  if (req.method !== "POST") return reply(req, { error: "Method not allowed" }, 405);

  const body = await req.json().catch(() => null) as Record<string, unknown> | null;
  const matric = typeof body?.matric_number === "string" ? body.matric_number.trim().toUpperCase() : "";
  const password = typeof body?.password === "string" ? body.password : "";
  if (!/^[A-Z0-9/.-]{3,32}$/.test(matric) || password.length < 1 || password.length > 256) {
    return reply(req, { error: "Invalid matric number or password" }, 401);
  }

  const ip = req.headers.get("cf-connecting-ip")
    || req.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
    || "unknown-client";
  const [matricKey, ipKey] = await Promise.all([
    hashKey("campus-matric:" + matric),
    hashKey("campus-matric-ip:" + ip),
  ]);
  const [matricLimit, ipLimit] = await Promise.all([
    admin.rpc("consume_rate_limit_keyed", {
      p_scope: "campus_matric_signin",
      p_key: matricKey,
      p_limit: 5,
      p_window_seconds: 900,
    }),
    admin.rpc("consume_rate_limit_keyed", {
      p_scope: "campus_matric_signin_ip",
      p_key: ipKey,
      p_limit: 40,
      p_window_seconds: 900,
    }),
  ]);
  if (matricLimit.error || ipLimit.error) {
    return reply(req, { error: "Sign-in is temporarily unavailable. Try email sign-in instead." }, 503);
  }
  if (!matricLimit.data?.allowed || !ipLimit.data?.allowed) {
    return reply(req, { error: "Too many sign-in attempts. Wait 15 minutes or use your email to sign in." }, 429);
  }

  const { data: student, error: studentError } = await admin
    .from("cp_students")
    .select("campus_plug_user_id,is_active")
    .eq("matric_number", matric)
    .maybeSingle();

  // Keep the response identical for unknown, unlinked, inactive and wrong-password cases.
  if (studentError || !student?.is_active || !student.campus_plug_user_id) {
    return reply(req, { error: "Invalid matric number or password. If this is your first matric sign-in, use email and connect your department account first." }, 401);
  }

  const { data: account, error: accountError } = await admin.auth.admin.getUserById(student.campus_plug_user_id);
  const campusUser = account?.user;
  const email = campusUser?.email;
  if (accountError || !campusUser || !email || !campusUser.email_confirmed_at) {
    return reply(req, { error: "Invalid matric number or password" }, 401);
  }

  const { data: signedIn, error: signInError } = await auth.auth.signInWithPassword({ email, password });
  if (signInError || !signedIn.session) {
    return reply(req, { error: "Invalid matric number or password" }, 401);
  }

  return reply(req, {
    session: {
      access_token: signedIn.session.access_token,
      refresh_token: signedIn.session.refresh_token,
      expires_in: signedIn.session.expires_in,
      token_type: signedIn.session.token_type,
    },
  });
});

// Sign-up without Supabase's built-in mailer (it allows only a few emails an hour, and when the limit
// is hit auth.signUp fails with "email rate limit exceeded", so nobody can register).
// Creates the account with the service role (GoTrue sends no email), then sends BabyCam's own
// confirmation email from babycam.io through the send-confirmation function (Resend).
// Answers { status: "created" } or { status: "exists" }; errors as { error }.
// deno-lint-ignore-file no-explicit-any
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...cors, "Content-Type": "application/json" } });

const MIN_PASSWORD_LENGTH = 8;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  let body: any = {};
  try { body = await req.json(); } catch { /* empty */ }
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";
  const displayName = typeof body.displayName === "string" ? body.displayName.trim().slice(0, 80) : "";
  const lang = typeof body.lang === "string" ? body.lang.slice(0, 12) : "en";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 320) return json({ error: "Enter a valid email address" }, 400);
  if (password.length < MIN_PASSWORD_LENGTH || password.length > 72) return json({ error: `Use at least ${MIN_PASSWORD_LENGTH} characters for your password.` }, 400);

  const url = Deno.env.get("SUPABASE_URL")!;
  const admin = createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: cfg } = await admin.from("app_settings").select("setting_value").eq("setting_key", "app_config").maybeSingle();
  if ((cfg?.setting_value as any)?.signups_enabled === false) return json({ error: "New sign-ups are paused right now. Please try again later." }, 403);

  const { error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: false,
    user_metadata: { display_name: displayName },
  });
  if (error) {
    if (/already|registered|exists/i.test(error.message)) return json({ status: "exists" });
    console.error("createUser", error.message);
    return json({ error: "Could not create the account. Please try again." }, 400);
  }

  // Our own confirmation email (Resend). Failure here still leaves a usable account: signing in
  // with the password resends the email.
  try {
    await fetch(`${url}/functions/v1/send-confirmation`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, lang, reason: "signup" }),
    });
  } catch (e) {
    console.error("send-confirmation", String(e));
  }
  return json({ status: "created" });
});

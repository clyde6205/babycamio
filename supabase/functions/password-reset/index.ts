// "Forgot password?" — emails a 6-digit reset code from babycam.io (Resend).
// Public endpoint: always answers { ok: true } so it never reveals who has an account.
// The code is Supabase's own recovery code; the app checks it with auth.verifyOtp({ type: "recovery" })
// and then sets the new password. At most one email per address per minute.
// deno-lint-ignore-file no-explicit-any
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...cors, "Content-Type": "application/json" } });

const FROM = "BabyCam.io <hello@babycam.io>";
const REPLY_TO = "ceo@babycam.io";

type Copy = { subject: string; body: string; ignore: string };
const COPY: Record<string, Copy> = {
  en: { subject: "Your BabyCam.io password reset code", body: "Enter this code in BabyCam.io to choose a new password. It works for 1 hour.", ignore: "Didn't ask to reset your password? You can ignore this email; your password stays the same." },
  es: { subject: "Tu código para restablecer la contraseña de BabyCam.io", body: "Escribe este código en BabyCam.io para elegir una nueva contraseña. Sirve durante 1 hora.", ignore: "¿No lo pediste? Ignora este correo; tu contraseña no cambia." },
  fr: { subject: "Votre code de réinitialisation BabyCam.io", body: "Saisissez ce code dans BabyCam.io pour choisir un nouveau mot de passe. Il est valable 1 heure.", ignore: "Vous n'avez rien demandé ? Ignorez cet e-mail ; votre mot de passe ne change pas." },
  pt: { subject: "Seu código para redefinir a senha do BabyCam.io", body: "Digite este código no BabyCam.io para escolher uma nova senha. Ele vale por 1 hora.", ignore: "Não pediu? Ignore este e-mail; sua senha continua a mesma." },
  de: { subject: "Dein BabyCam.io-Code zum Zurücksetzen des Passworts", body: "Gib diesen Code in BabyCam.io ein, um ein neues Passwort zu wählen. Er gilt 1 Stunde.", ignore: "Nicht angefordert? Ignoriere diese E-Mail; dein Passwort bleibt gleich." },
  tl: { subject: "Ang code mo para i-reset ang password sa BabyCam.io", body: "Ilagay ang code na ito sa BabyCam.io para pumili ng bagong password. Gumagana ito nang 1 oras.", ignore: "Hindi ka humiling? Balewalain ang email na ito; hindi magbabago ang password mo." },
  hi: { subject: "आपका BabyCam.io पासवर्ड रीसेट कोड", body: "नया पासवर्ड चुनने के लिए यह कोड BabyCam.io में डालें। यह 1 घंटे तक काम करता है।", ignore: "आपने अनुरोध नहीं किया? इस ईमेल को अनदेखा करें; आपका पासवर्ड नहीं बदलेगा।" },
};

// Sent when someone asks for a reset code for an address that has no BabyCam.io account. It goes only
// to that address, so it reveals nothing to the person who typed it, and it stops the "no code arrived" dead end.
type NoAccount = { subject: string; body: string; button: string };
const NO_ACCOUNT: Record<string, NoAccount> = {
  en: { subject: "No BabyCam.io account uses this email", body: "Someone (probably you) asked for a BabyCam.io password reset code for this email, but no account uses it. Accounts from before 21 December 2026 were not carried over, so please create a new free account.", button: "Create a free account" },
  es: { subject: "Ninguna cuenta de BabyCam.io usa este correo", body: "Alguien (probablemente tú) pidió un código para restablecer la contraseña de BabyCam.io con este correo, pero ninguna cuenta lo usa. Las cuentas anteriores al 21 de diciembre de 2026 no se conservaron; crea una cuenta gratis nueva.", button: "Crear una cuenta gratis" },
  fr: { subject: "Aucun compte BabyCam.io n'utilise cet e-mail", body: "Quelqu'un (sans doute vous) a demandé un code de réinitialisation BabyCam.io pour cet e-mail, mais aucun compte ne l'utilise. Les comptes d'avant le 21 décembre 2026 n'ont pas été conservés : créez un nouveau compte gratuit.", button: "Créer un compte gratuit" },
  pt: { subject: "Nenhuma conta BabyCam.io usa este e-mail", body: "Alguém (provavelmente você) pediu um código para redefinir a senha do BabyCam.io com este e-mail, mas nenhuma conta o usa. As contas anteriores a 21 de dezembro de 2026 não foram mantidas; crie uma nova conta grátis.", button: "Criar conta grátis" },
  de: { subject: "Kein BabyCam.io-Konto nutzt diese E-Mail", body: "Jemand (vermutlich du) hat für diese E-Mail einen BabyCam.io-Code zum Zurücksetzen angefordert, aber kein Konto nutzt sie. Konten von vor dem 21. Dezember 2026 wurden nicht übernommen; bitte erstelle ein neues kostenloses Konto.", button: "Kostenloses Konto erstellen" },
  tl: { subject: "Walang BabyCam.io account na gumagamit ng email na ito", body: "May humiling (malamang ikaw) ng code para i-reset ang password sa BabyCam.io para sa email na ito, pero walang account na gumagamit nito. Hindi nailipat ang mga account bago ang 21 Disyembre 2026, kaya gumawa ng bagong libreng account.", button: "Gumawa ng libreng account" },
  hi: { subject: "इस ईमेल से कोई BabyCam.io खाता नहीं है", body: "किसी ने (शायद आपने) इस ईमेल के लिए BabyCam.io पासवर्ड रीसेट कोड माँगा, पर इस ईमेल से कोई खाता नहीं है। 21 दिसंबर 2026 से पहले के खाते नहीं लाए गए, इसलिए कृपया नया मुफ़्त खाता बनाएँ।", button: "मुफ़्त खाता बनाएँ" },
};

const esc = (v: string) => v.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function render(copy: Copy, code: string) {
  const html = `<!doctype html><html><body style="margin:0;background:#f3f6fb;font-family:Arial,Helvetica,sans-serif;color:#0a1628">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="100%" style="max-width:480px;background:#ffffff;border-radius:14px;padding:28px" cellpadding="0" cellspacing="0">
<tr><td style="font-size:22px;font-weight:bold;padding-bottom:18px">Baby<span style="color:#2563eb">Cam</span>.io</td></tr>
<tr><td style="font-size:16px;line-height:1.5;padding-bottom:18px">${esc(copy.body)}</td></tr>
<tr><td align="center" style="padding-bottom:22px"><div style="display:inline-block;background:#eef3ff;color:#0a1628;font-weight:bold;font-size:32px;letter-spacing:8px;padding:14px 24px;border-radius:10px">${esc(code)}</div></td></tr>
<tr><td style="font-size:13px;color:#5b6b82;line-height:1.5">${esc(copy.ignore)}<br><br>BabyCam.io · ${REPLY_TO}</td></tr>
</table></td></tr></table></body></html>`;
  const text = `${copy.body}\n\n${code}\n\n${copy.ignore}\n\nBabyCam.io · ${REPLY_TO}`;
  return { html, text };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  let body: any = {};
  try { body = await req.json(); } catch { /* empty */ }
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const lang = typeof body.lang === "string" ? body.lang.toLowerCase().split("-")[0] : "en";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 320) return json({ error: "Enter a valid email address" }, 400);

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // One email per address per minute.
  const since = new Date(Date.now() - 60_000).toISOString();
  const { count } = await admin.from("confirmation_email_log").select("id", { count: "exact", head: true })
    .eq("email", email).eq("reason", "password-reset").gte("sent_at", since);
  if ((count ?? 0) > 0) return json({ ok: true });

  const log = async (ok: boolean, detail: string) => {
    await admin.from("confirmation_email_log").insert({ email, ok, reason: "password-reset", detail: detail.slice(0, 300) });
    return json({ ok: true });
  };

  const { data: linkData, error: linkError } = await admin.auth.admin.generateLink({ type: "recovery", email });
  const code = (linkData as any)?.properties?.email_otp;
  const { data: key } = await admin.rpc("email_send_key");
  if (!key) return log(false, "no resend key");

  if (linkError || !code) {
    // No such account: tell the address owner (only them) instead of sending nothing.
    const na = NO_ACCOUNT[lang] ?? NO_ACCOUNT.en;
    const signup = "https://babycam.io/signup";
    const html = `<!doctype html><html><body style="margin:0;background:#f3f6fb;font-family:Arial,Helvetica,sans-serif;color:#0a1628">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="100%" style="max-width:480px;background:#ffffff;border-radius:14px;padding:28px" cellpadding="0" cellspacing="0">
<tr><td style="font-size:22px;font-weight:bold;padding-bottom:18px">Baby<span style="color:#2563eb">Cam</span>.io</td></tr>
<tr><td style="font-size:16px;line-height:1.5;padding-bottom:22px">${esc(na.body)}</td></tr>
<tr><td align="center" style="padding-bottom:22px"><a href="${signup}" style="display:inline-block;background:#2563eb;color:#ffffff;text-decoration:none;font-weight:bold;font-size:16px;padding:14px 26px;border-radius:10px">${esc(na.button)}</a></td></tr>
<tr><td style="font-size:13px;color:#5b6b82;line-height:1.5">BabyCam.io · ${REPLY_TO}</td></tr>
</table></td></tr></table></body></html>`;
    const text = `${na.body}\n\n${na.button}: ${signup}\n\nBabyCam.io · ${REPLY_TO}`;
    const r = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: FROM, to: [email], reply_to: REPLY_TO, subject: na.subject, html, text }),
    });
    return log(r.ok, `no-account ${r.status} ${(await r.text()).slice(0, 180)}`);
  }

  const copy = COPY[lang] ?? COPY.en;
  const { html, text } = render(copy, String(code));
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: FROM, to: [email], reply_to: REPLY_TO, subject: copy.subject, html, text }),
  });
  return log(res.ok, `${res.status} ${(await res.text()).slice(0, 200)}`);
});

// Sends BabyCam's own "confirm your email" message from babycam.io (Resend).
// Public endpoint: always answers { ok: true } so it never reveals who has an account.
// A link is only sent to an existing, still-unconfirmed account, at most once a minute.
// deno-lint-ignore-file no-explicit-any
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...cors, "Content-Type": "application/json" } });

const SITE = "https://babycam.io";
const FROM = "BabyCam.io <hello@babycam.io>";
const REPLY_TO = "ceo@babycam.io";

type Copy = { subject: string; hi: string; body: string; button: string; ignore: string };
const COPY: Record<string, Copy> = {
  en: { subject: "Confirm your BabyCam.io account", hi: "Hi", body: "Tap the button to confirm your email. You'll be signed in and can start your first camera right away.", button: "Confirm & open BabyCam", ignore: "Didn't sign up for BabyCam.io? You can ignore this email." },
  es: { subject: "Confirma tu cuenta de BabyCam.io", hi: "Hola", body: "Toca el botón para confirmar tu correo. Iniciarás sesión y podrás empezar tu primera cámara enseguida.", button: "Confirmar y abrir BabyCam", ignore: "¿No te registraste en BabyCam.io? Puedes ignorar este correo." },
  fr: { subject: "Confirmez votre compte BabyCam.io", hi: "Bonjour", body: "Touchez le bouton pour confirmer votre e-mail. Vous serez connecté et pourrez lancer votre première caméra tout de suite.", button: "Confirmer et ouvrir BabyCam", ignore: "Vous ne vous êtes pas inscrit à BabyCam.io ? Ignorez cet e-mail." },
  pt: { subject: "Confirme sua conta BabyCam.io", hi: "Olá", body: "Toque no botão para confirmar seu e-mail. Você entrará na conta e poderá iniciar sua primeira câmera na hora.", button: "Confirmar e abrir o BabyCam", ignore: "Não se cadastrou no BabyCam.io? Ignore este e-mail." },
  de: { subject: "Bestätige dein BabyCam.io-Konto", hi: "Hallo", body: "Tippe auf den Button, um deine E-Mail zu bestätigen. Du wirst angemeldet und kannst sofort deine erste Kamera starten.", button: "Bestätigen & BabyCam öffnen", ignore: "Nicht bei BabyCam.io registriert? Dann ignoriere diese E-Mail." },
  zh: { subject: "确认您的 BabyCam.io 账户", hi: "您好", body: "点击按钮确认您的邮箱。您将自动登录，并可以立即开启第一个摄像头。", button: "确认并打开 BabyCam", ignore: "没有注册 BabyCam.io？请忽略此邮件。" },
  ja: { subject: "BabyCam.io アカウントの確認", hi: "こんにちは", body: "ボタンをタップしてメールアドレスを確認してください。ログインされ、すぐに最初のカメラを始められます。", button: "確認して BabyCam を開く", ignore: "BabyCam.io に登録していない場合は、このメールを無視してください。" },
  ko: { subject: "BabyCam.io 계정을 확인하세요", hi: "안녕하세요", body: "버튼을 눌러 이메일을 확인하세요. 바로 로그인되어 첫 카메라를 시작할 수 있습니다.", button: "확인하고 BabyCam 열기", ignore: "BabyCam.io에 가입하지 않았다면 이 이메일을 무시하세요." },
  ar: { subject: "أكّد حسابك في BabyCam.io", hi: "مرحبًا", body: "اضغط على الزر لتأكيد بريدك الإلكتروني. سيتم تسجيل دخولك ويمكنك تشغيل أول كاميرا فورًا.", button: "التأكيد وفتح BabyCam", ignore: "لم تسجّل في BabyCam.io؟ يمكنك تجاهل هذه الرسالة." },
  hi: { subject: "अपना BabyCam.io खाता पुष्टि करें", hi: "नमस्ते", body: "अपना ईमेल पुष्टि करने के लिए बटन दबाएँ। आप साइन इन हो जाएँगे और तुरंत अपना पहला कैमरा शुरू कर सकते हैं।", button: "पुष्टि करें और BabyCam खोलें", ignore: "BabyCam.io पर साइन अप नहीं किया? इस ईमेल को अनदेखा करें।" },
  sw: { subject: "Thibitisha akaunti yako ya BabyCam.io", hi: "Habari", body: "Gusa kitufe kuthibitisha barua pepe yako. Utaingia moja kwa moja na kuanza kamera yako ya kwanza.", button: "Thibitisha na ufungue BabyCam", ignore: "Hukujisajili BabyCam.io? Puuza barua pepe hii." },
  tl: { subject: "Kumpirmahin ang iyong BabyCam.io account", hi: "Kumusta", body: "I-tap ang button para kumpirmahin ang email mo. Masa-sign in ka agad at puwede mo nang simulan ang unang camera mo.", button: "Kumpirmahin at buksan ang BabyCam", ignore: "Hindi ka nag-sign up sa BabyCam.io? Puwede mong balewalain ang email na ito." },
  ru: { subject: "Подтвердите аккаунт BabyCam.io", hi: "Здравствуйте", body: "Нажмите кнопку, чтобы подтвердить почту. Вы сразу войдёте и сможете запустить первую камеру.", button: "Подтвердить и открыть BabyCam", ignore: "Не регистрировались в BabyCam.io? Просто проигнорируйте это письмо." },
};

const esc = (v: string) => v.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function render(copy: Copy, name: string, link: string) {
  const greet = name ? `${copy.hi} ${esc(name)},` : `${copy.hi},`;
  const html = `<!doctype html><html><body style="margin:0;background:#f3f6fb;font-family:Arial,Helvetica,sans-serif;color:#0a1628">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:28px 12px">
<table role="presentation" width="100%" style="max-width:480px;background:#ffffff;border-radius:14px;padding:28px" cellpadding="0" cellspacing="0">
<tr><td style="font-size:22px;font-weight:bold;padding-bottom:18px">Baby<span style="color:#2563eb">Cam</span>.io</td></tr>
<tr><td style="font-size:16px;line-height:1.5;padding-bottom:10px">${greet}</td></tr>
<tr><td style="font-size:16px;line-height:1.5;padding-bottom:22px">${esc(copy.body)}</td></tr>
<tr><td align="center" style="padding-bottom:22px"><a href="${link}" style="display:inline-block;background:#2563eb;color:#ffffff;text-decoration:none;font-weight:bold;font-size:16px;padding:14px 26px;border-radius:10px">${esc(copy.button)}</a></td></tr>
<tr><td style="font-size:13px;color:#5b6b82;line-height:1.5">${esc(copy.ignore)}<br><br>BabyCam.io · ${REPLY_TO}</td></tr>
</table></td></tr></table></body></html>`;
  const text = `${greet}\n\n${copy.body}\n\n${copy.button}: ${link}\n\n${copy.ignore}\n\nBabyCam.io · ${REPLY_TO}`;
  return { html, text };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  let body: any = {};
  try { body = await req.json(); } catch { /* empty */ }
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const lang = typeof body.lang === "string" ? body.lang.toLowerCase().split("-")[0] : "en";
  const reason = typeof body.reason === "string" ? body.reason.slice(0, 40) : "signup";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 320) return json({ error: "Enter a valid email address" }, 400);

  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data: userId, error: reserveError } = await admin.rpc("confirmation_reserve", { _email: email, _reason: reason });
  if (reserveError) { console.error("reserve", reserveError.message); return json({ ok: true }); }
  if (!userId) return json({ ok: true }); // no unconfirmed account, or sent very recently

  const finish = async (ok: boolean, detail: string) => {
    await admin.rpc("confirmation_result", { _email: email, _ok: ok, _detail: detail });
    return json({ ok: true });
  };

  const { data: linkData, error: linkError } = await admin.auth.admin.generateLink({
    type: "magiclink",
    email,
    options: { redirectTo: `${SITE}/dashboard` },
  });
  // Link straight to babycam.io with the hashed token; the app verifies it in the browser. This does
  // not depend on the auth server's Site URL / redirect list, and mail scanners that pre-open links
  // cannot spend the one-time token.
  const hashed = (linkData as any)?.properties?.hashed_token;
  if (linkError || !hashed) return finish(false, `link: ${linkError?.message ?? "no link"}`);
  const link = `${SITE}/login?token_hash=${encodeURIComponent(String(hashed))}&type=magiclink`;

  const { data: key } = await admin.rpc("email_send_key");
  if (!key) return finish(false, "no resend key");

  const name = String((linkData as any)?.user?.user_metadata?.display_name ?? "").slice(0, 60);
  const copy = COPY[lang] ?? COPY.en;
  const { html, text } = render(copy, name, link);

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: FROM, to: [email], reply_to: REPLY_TO, subject: copy.subject, html, text }),
  });
  const out = await res.text();
  return finish(res.ok, `${res.status} ${out.slice(0, 200)}`);
});

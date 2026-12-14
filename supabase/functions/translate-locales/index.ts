// Founder/engine tool: translates missing app phrases into one language with the Lovable AI gateway.
// Locked: the caller must send x-job-key equal to the Vault secret "engine_job_key".
// Returns { lang, translations } — the same keys and shapes (strings or lists) that were sent.
// deno-lint-ignore-file no-explicit-any
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
  const { data: jobKey } = await admin.rpc("engine_job_key");
  const sent = req.headers.get("x-job-key") ?? "";
  if (!jobKey || sent.length < 24 || sent !== jobKey) return json({ error: "Forbidden" }, 403);

  const body = await req.json().catch(() => ({}));
  const lang = String(body.lang ?? "");
  const langName = String(body.langName ?? lang);
  const strings = body.strings as Record<string, string | string[]>;
  if (!lang || !strings || typeof strings !== "object") return json({ error: "lang and strings required" }, 400);

  const key = Deno.env.get("LOVABLE_API_KEY");
  if (!key) return json({ error: "LOVABLE_API_KEY missing" }, 500);

  const system = [
    `You are a professional app localizer. Translate the JSON values from English into ${langName} (language code ${lang}).`,
    "The app is BabyCam.io, a baby monitor that turns phones into a live camera and viewer.",
    "Rules: keep every JSON key unchanged; translate only values; keep {{placeholders}}, URLs, email addresses, emoji, brand names (BabyCam, BabyCam.io, Pro, QR, Wi-Fi, PayPal, GCash, Chrome, Safari, iPhone, Android, Messenger, WhatsApp) unchanged;",
    "a value that is a list must stay a list with exactly the same number of items; use natural, short, friendly wording a parent would understand, in the native script;",
    "return ONLY a JSON object with the same keys.",
  ].join(" ");

  const res = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model: typeof body.model === "string" ? body.model : "google/gemini-2.5-flash",
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: system },
        { role: "user", content: JSON.stringify(strings) },
      ],
    }),
  });
  if (!res.ok) return json({ error: `gateway ${res.status}`, detail: (await res.text()).slice(0, 400) }, 502);
  const out = await res.json();
  const text: string = out?.choices?.[0]?.message?.content ?? "";
  const cleaned = text.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  try {
    return json({ lang, translations: JSON.parse(cleaned), usage: out?.usage ?? null });
  } catch {
    return json({ error: "bad json from model", raw: text.slice(0, 2000) }, 502);
  }
});

// Founder/engine tool: fills missing app phrases in every language with the Lovable AI gateway.
// Locked: the caller must send x-job-key equal to the Vault secret "engine_job_key".
//   { action: "next" }   → takes one queued job (language + part 1-6) from i18n_jobs, translates the
//                          English phrases that language is missing on babycam.io, checks them,
//                          saves i18n-out/<lang>/<part>.json
//   { action: "bundle" } → merges every finished file into i18n-out/all.json
// deno-lint-ignore-file no-explicit-any
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });

const BUCKET = "i18n-out";
const SITE = "https://babycam.io";
const flat = (obj: Record<string, any>, prefix = ""): Record<string, any> =>
  Object.entries(obj).reduce((acc, [k, v]) => {
    const key = prefix ? `${prefix}.${k}` : k;
    return v && typeof v === "object" && !Array.isArray(v) ? { ...acc, ...flat(v, key) } : { ...acc, [key]: v };
  }, {} as Record<string, any>);

/** English phrases this language is missing on the live site, split into `parts` and returning part `n`. */
async function missingPart(lang: string, n: number, parts: number) {
  const get = async (code: string) => {
    const r = await fetch(`${SITE}/locales/${code}/translation.json?ts=${Date.now()}`);
    if (!r.ok) throw new Error(`fetch ${code} ${r.status}`);
    return flat(await r.json());
  };
  const [en, cur] = await Promise.all([get("en"), get(lang)]);
  const keys = Object.keys(en).filter((k) => !(k in cur)).sort();
  const size = Math.ceil(keys.length / parts);
  return Object.fromEntries(keys.slice((n - 1) * size, n * size).map((k) => [k, en[k]]));
}

const KEEP = "BabyCam, BabyCam.io, Pro, QR, Wi-Fi, PayPal, GCash, Maya, Chrome, Safari, iPhone, Android, Messenger, WhatsApp, Telegram, Viber, LINE, Facebook, LiveKit, Stripe";

function check(src: Record<string, any>, out: any) {
  const good: Record<string, any> = {};
  const bad: string[] = [];
  if (!out || typeof out !== "object") return { good, bad: Object.keys(src) };
  for (const [k, en] of Object.entries(src)) {
    const v = out[k];
    const holders = (Array.isArray(en) ? en.join("|") : String(en)).match(/{{\s*\w+\s*}}/g) ?? [];
    let ok = false;
    if (Array.isArray(en)) ok = Array.isArray(v) && v.length === en.length && v.every((x: any) => typeof x === "string" && x.trim() && !x.includes("|"));
    else ok = typeof v === "string" && v.trim().length > 0 && v.split("|").length === String(en).split("|").length;
    if (ok) {
      const flat = Array.isArray(v) ? v.join("|") : String(v);
      ok = holders.every((h) => flat.includes(h));
    }
    if (ok) good[k] = v; else bad.push(k);
  }
  return { good, bad };
}

async function translate(key: string, lang: string, langName: string, strings: Record<string, any>, model: string) {
  const system = [
    `You are a professional app localizer. Translate the JSON values from English into ${langName} (language code ${lang}).`,
    "The app is BabyCam.io: it turns phones into a live baby camera and a viewer for parents.",
    `Rules: keep every JSON key unchanged; translate only values; keep {{placeholders}}, URLs, email addresses, emoji and these names unchanged: ${KEEP}.`,
    "A value that is a list must stay a list with exactly the same number of items. Use natural, short, friendly wording a parent would understand, written in the language's normal script.",
    "Legal text must keep its full meaning. Return ONLY a JSON object with the same keys.",
  ].join(" ");
  const res = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      response_format: { type: "json_object" },
      messages: [{ role: "system", content: system }, { role: "user", content: JSON.stringify(strings) }],
    }),
  });
  if (!res.ok) throw new Error(`gateway ${res.status} ${(await res.text()).slice(0, 200)}`);
  const out = await res.json();
  const text: string = out?.choices?.[0]?.message?.content ?? "";
  return JSON.parse(text.replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, ""));
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
  const { data: jobKey } = await admin.rpc("engine_job_key");
  const sent = req.headers.get("x-job-key") ?? "";
  if (!jobKey || sent.length < 24 || sent !== jobKey) return json({ error: "Forbidden" }, 403);
  const body = await req.json().catch(() => ({}));

  const { data: buckets } = await admin.storage.listBuckets();
  if (!buckets?.some((b: any) => b.name === BUCKET)) await admin.storage.createBucket(BUCKET, { public: true });

  if (body.action === "bundle") {
    const { data: jobs } = await admin.from("i18n_jobs").select("lang, chunk").eq("status", "done");
    const all: Record<string, Record<string, any>> = {};
    for (const j of jobs ?? []) {
      const { data } = await admin.storage.from(BUCKET).download(`${j.lang}/${j.chunk}.json`);
      if (!data) continue;
      all[j.lang] = { ...(all[j.lang] ?? {}), ...JSON.parse(await data.text()) };
    }
    const blob = new Blob([JSON.stringify(all)], { type: "application/json" });
    const { error } = await admin.storage.from(BUCKET).upload("all.json", blob, { upsert: true, contentType: "application/json" });
    return json({ ok: !error, languages: Object.keys(all).length, error: error?.message });
  }

  const ai = Deno.env.get("LOVABLE_API_KEY");
  if (!ai) return json({ error: "LOVABLE_API_KEY missing" }, 500);
  const { data: job } = await admin.rpc("i18n_claim");
  if (!job || !job.id) return json({ ok: true, idle: true });

  try {
    const src = await missingPart(job.lang, Number(String(job.chunk).replace(/\D/g, "")) || 1, 6);
    if (!Object.keys(src).length) {
      await admin.rpc("i18n_finish", { _id: job.id, _ok: true, _error: null });
      return json({ ok: true, lang: job.lang, chunk: job.chunk, translated: 0 });
    }
    let result = await translate(ai, job.lang, job.lang_name, src, "google/gemini-2.5-flash");
    let { good, bad } = check(src, result);
    if (bad.length) {
      const retry: Record<string, any> = Object.fromEntries(bad.map((k) => [k, src[k]]));
      result = await translate(ai, job.lang, job.lang_name, retry, "google/gemini-2.5-pro");
      const second = check(retry, result);
      good = { ...good, ...second.good };
      bad = second.bad;
    }
    const blob = new Blob([JSON.stringify(good)], { type: "application/json" });
    const { error: upErr } = await admin.storage.from(BUCKET).upload(`${job.lang}/${job.chunk}.json`, blob, { upsert: true, contentType: "application/json" });
    if (upErr) throw new Error(`upload ${upErr.message}`);
    await admin.rpc("i18n_finish", { _id: job.id, _ok: true, _error: bad.length ? `unchecked keys: ${bad.join(",").slice(0, 400)}` : null });
    return json({ ok: true, lang: job.lang, chunk: job.chunk, translated: Object.keys(good).length, failed: bad.length });
  } catch (e) {
    await admin.rpc("i18n_finish", { _id: job.id, _ok: false, _error: String((e as Error).message ?? e).slice(0, 400) });
    return json({ ok: false, lang: job.lang, error: String(e) }, 500);
  }
});

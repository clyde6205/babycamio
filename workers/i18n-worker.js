// BabyCam translation worker (Cloudflare). Every minute it fills app phrases that a language is
// still missing on babycam.io, using Workers AI (Mistral Small 3.1), checks each result, and keeps
// it in D1. GET /status shows progress; GET /export returns { lang: { key: value } } for merging.
// If the account's daily free AI allowance runs out, it pauses until the next UTC day.

const SITE = "https://babycam.io";
const MODEL = "@cf/mistralai/mistral-small-3.1-24b-instruct";
const BATCH = 18; // phrases per AI call
const CALLS = 6; // AI calls per minute
export const BATCH_CHARS = 1200; // English characters per AI call, so long (legal) texts are not cut off
export const MAX_TRIES = 4; // after this many failed tries a phrase is left for a person
const KEEP = "BabyCam, BabyCam.io, BabyCam.io™, Pro, QR, Wi-Fi, PayPal, GCash, Maya, GrabPay, PayMongo, M-Pesa, Chrome, Safari, iPhone, Android, Messenger, WhatsApp, Telegram, Viber, LINE, Facebook, LiveKit, Stripe, SMS, HD, 4K";

// Main languages first, then the Philippines, then the rest. Legal pages go last.
const ORDER = ["es","fr","pt","de","zh","ja","ko","ar","hi","sw","tl","ru","ceb","hil","ilo","id","vi","th","ms","bn","ur","fa","tr","it","pl","nl","uk","ro","el","he","jv","ta","te","mr","gu","kn","ml","pa","ne","si","my","km","lo","am","ha","yo","ig","zu","xh","so","rw","sn","ny","st","mg","om","ti","ps","sd","ckb","ku","ug","uz","kk","ky","tg","tk","tt","az","hy","ka","be","bg","mk","sr","bs","hr","sl","sk","cs","hu","lt","lv","et","fi","sv","nb","da","is","ga","gd","cy","fy","lb","mt","sq","eu","ca","gl","eo","af","haw","mi","sm","qu","ht","yi","zh-Hant","as","or","su","mn"];
const NAMES = { es:"Spanish",fr:"French",pt:"Portuguese",de:"German",zh:"Chinese (Simplified)",ja:"Japanese",ko:"Korean",ar:"Arabic",hi:"Hindi",sw:"Swahili",tl:"Filipino (Tagalog)",ru:"Russian",ceb:"Cebuano (Bisaya)",hil:"Hiligaynon (Ilonggo)",ilo:"Ilocano",id:"Indonesian",vi:"Vietnamese",th:"Thai",ms:"Malay",bn:"Bengali",ur:"Urdu",fa:"Persian (Farsi)",tr:"Turkish",it:"Italian",pl:"Polish",nl:"Dutch",uk:"Ukrainian",ro:"Romanian",el:"Greek",he:"Hebrew",jv:"Javanese",ta:"Tamil",te:"Telugu",mr:"Marathi",gu:"Gujarati",kn:"Kannada",ml:"Malayalam",pa:"Punjabi (Gurmukhi)",ne:"Nepali",si:"Sinhala",my:"Burmese",km:"Khmer",lo:"Lao",am:"Amharic",ha:"Hausa",yo:"Yoruba",ig:"Igbo",zu:"Zulu",xh:"Xhosa",so:"Somali",rw:"Kinyarwanda",sn:"Shona",ny:"Chichewa (Nyanja)",st:"Sesotho",mg:"Malagasy",om:"Oromo",ti:"Tigrinya",ps:"Pashto",sd:"Sindhi",ckb:"Kurdish (Sorani, Arabic script)",ku:"Kurdish (Kurmanji, Latin script)",ug:"Uyghur (Arabic script)",uz:"Uzbek (Latin)",kk:"Kazakh",ky:"Kyrgyz",tg:"Tajik",tk:"Turkmen",tt:"Tatar",az:"Azerbaijani",hy:"Armenian",ka:"Georgian",be:"Belarusian",bg:"Bulgarian",mk:"Macedonian",sr:"Serbian (Cyrillic)",bs:"Bosnian",hr:"Croatian",sl:"Slovenian",sk:"Slovak",cs:"Czech",hu:"Hungarian",lt:"Lithuanian",lv:"Latvian",et:"Estonian",fi:"Finnish",sv:"Swedish",nb:"Norwegian (Bokmål)",da:"Danish",is:"Icelandic",ga:"Irish",gd:"Scottish Gaelic",cy:"Welsh",fy:"Western Frisian",lb:"Luxembourgish",mt:"Maltese",sq:"Albanian",eu:"Basque",ca:"Catalan",gl:"Galician",eo:"Esperanto",af:"Afrikaans",haw:"Hawaiian",mi:"Maori",sm:"Samoan",qu:"Quechua",ht:"Haitian Creole",yi:"Yiddish","zh-Hant":"Chinese (Traditional)",as:"Assamese",or:"Odia",su:"Sundanese",mn:"Mongolian (Cyrillic)" };
const LEGAL = /^(terms|privacy|disclaimer)\./;

function flat(o, p = "", out = {}) {
  for (const k in o) {
    const v = o[k], key = p ? p + "." + k : k;
    if (v && typeof v === "object" && !Array.isArray(v)) flat(v, key, out); else out[key] = v;
  }
  return out;
}

function valid(en, v) {
  if (Array.isArray(en)) return Array.isArray(v) && v.length === en.length && v.every((x) => typeof x === "string" && x.trim() && !x.includes("|"));
  if (typeof v !== "string" || !v.trim() || v.split("|").length !== String(en).split("|").length) return false;
  if (/^\s*[{[]/.test(v) && !/^\s*[{[]/.test(String(en))) return false;
  return (String(en).match(/{{\s*\w+\s*}}/g) || []).every((h) => v.includes(h));
}

// Plans this minute's AI calls: new phrases grouped up to BATCH keys / BATCH_CHARS characters,
// then phrases that failed before, one per call. Phrases that failed MAX_TRIES times are skipped.
export function planBatches(todo, en, tries) {
  const order = (a, b) => (LEGAL.test(a) - LEGAL.test(b)) || a.localeCompare(b);
  const live = todo.filter((k) => (tries[k] || 0) < MAX_TRIES);
  const fresh = live.filter((k) => !tries[k]).sort(order);
  const retry = live.filter((k) => tries[k]).sort(order);
  const batches = [];
  let cur = [], chars = 0;
  for (const k of fresh) {
    if (batches.length >= CALLS) break;
    const size = JSON.stringify(en[k]).length;
    if (cur.length && (cur.length >= BATCH || chars + size > BATCH_CHARS)) { batches.push(cur); cur = []; chars = 0; }
    if (batches.length >= CALLS) break;
    cur.push(k); chars += size;
  }
  if (cur.length && batches.length < CALLS) batches.push(cur);
  for (const k of retry) { if (batches.length >= CALLS) break; batches.push([k]); }
  return batches;
}

async function getJson(url) {
  const r = await fetch(`${url}?v=${Date.now()}`, { cf: { cacheTtl: 0 } });
  if (!r.ok) throw new Error(`${url} ${r.status}`);
  return r.json();
}

async function translate(env, lang, batch) {
  const system = `You are a professional app localizer. Translate the JSON values from English into ${NAMES[lang] || lang}. ` +
    "The app is BabyCam.io: it turns phones into a live baby camera and a viewer for parents. " +
    `Keep every key unchanged. Keep {{placeholders}}, URLs, email addresses, emoji and these names unchanged: ${KEEP}. ` +
    "A value that is a list must stay a list with the same number of items. Use natural, short, friendly wording a parent understands, in the language's usual script. " +
    "Legal text must keep its full meaning. Return ONLY one JSON object with the same keys, no explanations.";
  const res = await env.AI.run(MODEL, { messages: [{ role: "system", content: system }, { role: "user", content: JSON.stringify(batch) }], max_tokens: 4000, temperature: 0.2 });
  let text = res?.response ?? "";
  if (typeof text !== "string") text = JSON.stringify(text);
  const start = text.indexOf("{"), end = text.lastIndexOf("}");
  return JSON.parse(text.slice(start, end + 1));
}

async function setup(env) {
  await env.DB.batch([
    env.DB.prepare("CREATE TABLE IF NOT EXISTS tr (lang TEXT, k TEXT, v TEXT, PRIMARY KEY (lang, k))"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS fails (lang TEXT, k TEXT, n INTEGER, PRIMARY KEY (lang, k))"),
    env.DB.prepare("CREATE TABLE IF NOT EXISTS meta (name TEXT PRIMARY KEY, value TEXT)"),
  ]);
}

async function tick(env) {
  await setup(env);
  const paused = await env.DB.prepare("SELECT value FROM meta WHERE name='paused_until'").first("value");
  if (paused && Date.now() < Number(paused)) return { paused: new Date(Number(paused)).toISOString() };

  const en = flat(await getJson(`${SITE}/locales/en/translation.json`));
  const enCount = String(Object.keys(en).length);
  const finished = new Set((await env.DB.prepare("SELECT name FROM meta WHERE name LIKE 'done:%' AND value=?1").bind(enCount).all()).results.map((r) => r.name.slice(5)));
  for (const lang of ORDER) {
    if (finished.has(lang)) continue;
    const done = new Set((await env.DB.prepare("SELECT k FROM tr WHERE lang=?1").bind(lang).all()).results.map((r) => r.k));
    const tries = Object.fromEntries((await env.DB.prepare("SELECT k, n FROM fails WHERE lang=?1").bind(lang).all()).results.map((r) => [r.k, r.n]));
    let have;
    try { have = flat(await getJson(`${SITE}/locales/${lang}/translation.json`)); } catch { continue; }
    const todo = Object.keys(en).filter((k) => !(k in have) && !done.has(k) && (tries[k] || 0) < MAX_TRIES);
    if (!todo.length) { await env.DB.prepare("INSERT OR REPLACE INTO meta VALUES (?1, ?2)").bind("done:" + lang, enCount).run(); continue; }

    const batches = planBatches(todo, en, tries);
    let saved = 0, failed = 0;
    const results = await Promise.allSettled(batches.map(async (keys) => {
      const src = Object.fromEntries(keys.map((k) => [k, en[k]]));
      const out = await translate(env, lang, src);
      return { keys, src, out };
    }));
    const writes = [];
    const fail = (k) => env.DB.prepare("INSERT INTO fails VALUES (?1, ?2, 1) ON CONFLICT(lang, k) DO UPDATE SET n = n + 1").bind(lang, k);
    for (const [i, r] of results.entries()) {
      if (r.status === "rejected") {
        const msg = String(r.reason?.message || r.reason);
        if (/daily|allocation|4006|neurons/i.test(msg)) {
          const tomorrow = new Date(); tomorrow.setUTCHours(24, 5, 0, 0);
          await env.DB.prepare("INSERT OR REPLACE INTO meta VALUES ('paused_until', ?1)").bind(String(tomorrow.getTime())).run();
          await env.DB.prepare("INSERT OR REPLACE INTO meta VALUES ('last_error', ?1)").bind(msg.slice(0, 300)).run();
          return { lang, paused: true, msg: msg.slice(0, 200) };
        }
        await env.DB.prepare("INSERT OR REPLACE INTO meta VALUES ('last_error', ?1)").bind(`${lang}: ${msg}`.slice(0, 300)).run();
        // A broken or cut-off answer counts as a failed try, so the same call is not repeated forever.
        for (const k of batches[i]) { writes.push(fail(k)); failed++; }
        continue;
      }
      const { keys, src, out } = r.value;
      for (const k of keys) {
        if (valid(src[k], out?.[k])) { writes.push(env.DB.prepare("INSERT OR REPLACE INTO tr VALUES (?1, ?2, ?3)").bind(lang, k, JSON.stringify(out[k]))); saved++; }
        else { writes.push(fail(k)); failed++; }
      }
    }
    if (writes.length) await env.DB.batch(writes);
    await env.DB.prepare("INSERT OR REPLACE INTO meta VALUES ('last_run', ?1)").bind(JSON.stringify({ at: new Date().toISOString(), lang, saved, failed, left: todo.length - saved })).run();
    return { lang, saved, failed, left: todo.length - saved };
  }
  await env.DB.prepare("INSERT OR REPLACE INTO meta VALUES ('last_run', ?1)").bind(JSON.stringify({ at: new Date().toISOString(), all_done: true })).run();
  return { all_done: true };
}

export default {
  async scheduled(_event, env, ctx) { ctx.waitUntil(tick(env).catch(async (e) => {
    try { await env.DB.prepare("INSERT OR REPLACE INTO meta VALUES ('last_error', ?1)").bind(String(e?.message || e).slice(0, 300)).run(); } catch { /* ignore */ }
  })); },
  async fetch(req, env) {
    await setup(env);
    const url = new URL(req.url);
    const headers = { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" };
    if (url.pathname === "/run" && url.searchParams.get("k") === "bc-i18n-7f3a") {
      try { return new Response(JSON.stringify(await tick(env)), { headers }); }
      catch (e) { return new Response(JSON.stringify({ error: String(e?.stack || e).slice(0, 800) }), { headers }); }
    }
    if (url.pathname === "/status") {
      const per = (await env.DB.prepare("SELECT lang, count(*) n FROM tr GROUP BY lang").all()).results;
      const fails = (await env.DB.prepare("SELECT lang, count(*) n FROM fails WHERE n>=4 GROUP BY lang").all()).results;
      const rowsMeta = (await env.DB.prepare("SELECT name, value FROM meta").all()).results;
      const meta = Object.fromEntries(rowsMeta.filter((r) => !r.name.startsWith("done:")).map((r) => [r.name, r.value]));
      meta.finished_languages = rowsMeta.filter((r) => r.name.startsWith("done:")).map((r) => r.name.slice(5)).join(",");
      return new Response(JSON.stringify({ total: per.reduce((s, r) => s + r.n, 0), languages: per.length, per, gaveUp: fails, meta }), { headers });
    }
    if (url.pathname === "/export") {
      const lang = url.searchParams.get("lang");
      const rows = (lang ? await env.DB.prepare("SELECT lang, k, v FROM tr WHERE lang=?1").bind(lang).all() : await env.DB.prepare("SELECT lang, k, v FROM tr").all()).results;
      const out = {};
      for (const r of rows) (out[r.lang] ||= {})[r.k] = JSON.parse(r.v);
      return new Response(JSON.stringify(out), { headers });
    }
    return new Response(JSON.stringify({ ok: true, routes: ["/status", "/export", "/export?lang=xx"] }), { headers });
  },
};

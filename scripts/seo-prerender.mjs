#!/usr/bin/env node
// Builds crawlable, fast, static landing pages for every language at /<lang>/,
// a multilingual sitemap with hreflang alternates, and adds hreflang links to the
// app shell. Runs after `vite build`. Search engines index one page per language,
// which is what brings in non-English search traffic.
import fs from "node:fs";
import path from "node:path";
import { ROUTES, routeShell, shareShell } from "./route-seo.mjs";
import { GUIDES, guidePage, guidesIndex } from "./guides.mjs";
import { installHowTo } from "./install-howto.mjs";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
const DIST = path.join(ROOT, "dist");
const LOCALES = path.join(ROOT, "public", "locales");
const SITE = "https://babycam.io";
const RTL = new Set(["ar", "he", "fa", "ur", "ps", "sd", "ckb", "yi", "dv", "ug"]);

const readNames = () => {
  const names = {};
  for (const file of ["src/i18n.ts", "src/i18n-languages.ts"]) {
    const src = fs.readFileSync(path.join(ROOT, file), "utf8");
    for (const m of src.matchAll(/\{\s*code:\s*"([^"]+)",\s*name:\s*"([^"]+)",\s*english:\s*"([^"]+)"/g)) {
      names[m[1]] = { name: m[2], english: m[3] };
    }
  }
  return names;
};

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const hreflangOf = (code) => (code === "zh" ? "zh-Hans" : code === "tl" ? "fil" : code);

const names = readNames();
const langs = fs.readdirSync(LOCALES).filter((c) => fs.existsSync(path.join(LOCALES, c, "translation.json"))).sort();
const en = JSON.parse(fs.readFileSync(path.join(LOCALES, "en", "translation.json"), "utf8"));
const dict = Object.fromEntries(langs.map((c) => [c, JSON.parse(fs.readFileSync(path.join(LOCALES, c, "translation.json"), "utf8"))]));
const get = (lang, ns, key) => dict[lang]?.[ns]?.[key] ?? en[ns]?.[key] ?? "";

const urlFor = (code) => (code === "en" ? `${SITE}/` : `${SITE}/${code}/`);
const alternates = langs.map((c) => `<link rel="alternate" hreflang="${hreflangOf(c)}" href="${urlFor(c)}">`).join("\n    ")
  + `\n    <link rel="alternate" hreflang="x-default" href="${SITE}/">`;

const FEATURES = [
  ["multiNetwork", "multiNetworkDesc", "📶"],
  ["audioFallback", "audioFallbackDesc", "🎧"],
  ["twoWayAudio", "twoWayAudioDesc", "🗣️"],
  ["smartAlerts", "smartAlertsDesc", "🔔"],
  ["e2eSecure", "e2eSecureDesc", "🔒"],
  ["hdStreaming", "hdStreamingDesc", "🎥"],
];

const page = (lang) => {
  const t = (k) => get(lang, "landing", k);
  const p = (k) => get(lang, "pricing", k);
  const installLabel = get(lang, "install", "installNow");
  const dir = RTL.has(lang) ? "rtl" : "ltr";
  const title = `${t("heroTitle")} — ${t("heroTitleSub")} | BabyCam.io`;
  const desc = t("heroDesc");
  const freeFeatures = (dict[lang]?.pricing?.freeFeatures || en.pricing.freeFeatures).slice(0, 5);
  const proFeatures = (dict[lang]?.pricing?.proFeatures || en.pricing.proFeatures).slice(0, 7);
  const app = (p2) => `/${p2}?lng=${encodeURIComponent(lang)}`;
  const howTo = installHowTo(lang === "en" ? en.install : dict[lang]?.install, hreflangOf(lang), urlFor(lang));
  const langLinks = langs.map((c) => `<a href="${c === "en" ? "/" : `/${c}/`}" hreflang="${hreflangOf(c)}" lang="${c}"${c === lang ? ' aria-current="page"' : ""}>${esc(names[c]?.name || c)}</a>`).join(" ");
  const ld = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "WebPage", "@id": urlFor(lang), url: urlFor(lang), name: title, description: desc, inLanguage: hreflangOf(lang) },
      {
        "@type": "SoftwareApplication", name: "BabyCam.io", applicationCategory: "LifestyleApplication",
        operatingSystem: "Android, iOS, Windows, macOS, Web", url: urlFor(lang), description: desc, inLanguage: hreflangOf(lang),
        offers: [
          { "@type": "Offer", price: "0", priceCurrency: "USD", name: p("free"), description: "60-day free trial", eligibleDuration: { "@type": "QuantitativeValue", value: 60, unitCode: "DAY" } },
          { "@type": "Offer", price: "10.97", priceCurrency: "USD", name: "BabyCam Pro (monthly)", url: `${SITE}/pricing` },
          { "@type": "Offer", price: "99.00", priceCurrency: "USD", name: "BabyCam Pro (yearly)", url: `${SITE}/pricing` },
        ],
        image: `${SITE}/og-image.jpg`,
        publisher: { "@id": `${SITE}/#org` },
      },
      {
        "@type": "Organization", "@id": `${SITE}/#org`, name: "BabyCam.io", url: SITE, logo: `${SITE}/app-icon-512.png`, email: "ceo@babycam.io",
        contactPoint: [{ "@type": "ContactPoint", contactType: "customer support", email: "ceo@babycam.io", availableLanguage: ["English", "Filipino", "Spanish"] }],
        sameAs: ["https://facebook.com/babycam.io", "https://instagram.com/babycam.io", "https://x.com/babycamio"],
      },
      ...(howTo ? [howTo.ld] : []),
    ],
  };
  return `<!doctype html>
<html lang="${esc(lang)}" dir="${dir}">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${esc(title)}</title>
    <meta name="description" content="${esc(desc)}">
    <link rel="canonical" href="${urlFor(lang)}">
    ${alternates}
    <meta name="theme-color" content="#0a1628">
    <link rel="icon" href="/favicon.ico">
    <link rel="apple-touch-icon" href="/apple-touch-icon.png">
    <meta property="og:type" content="website">
    <meta property="og:url" content="${urlFor(lang)}">
    <meta property="og:title" content="${esc(title)}">
    <meta property="og:description" content="${esc(desc)}">
    <meta property="og:image" content="${SITE}/og-image.jpg">
    <meta property="og:image:width" content="1200">
    <meta property="og:image:height" content="630">
    <meta property="og:locale" content="${esc(hreflangOf(lang).replace("-", "_"))}">
    <meta property="og:site_name" content="BabyCam.io">
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:title" content="${esc(title)}">
    <meta name="twitter:description" content="${esc(desc)}">
    <meta name="twitter:image" content="${SITE}/og-image.jpg">
    <script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>
    <style>
      *{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",Roboto,"Noto Sans",sans-serif;background:#0a1628;color:#eef3ff;line-height:1.5}
      a{color:#8fc1ff}.wrap{max-width:960px;margin:0 auto;padding:20px}
      header{display:flex;align-items:center;gap:12px;justify-content:space-between}header img{width:40px;height:40px;border-radius:10px}
      .brand{display:flex;align-items:center;gap:10px;font-weight:700;font-size:20px;color:#fff;text-decoration:none}
      .hero{padding:40px 0 24px;text-align:center}h1{font-size:clamp(28px,6vw,48px);margin:0 0 8px}h1 small{display:block;font-size:.55em;color:#8fc1ff;font-weight:600}
      .lead{font-size:18px;color:#c7d6f2;max-width:720px;margin:0 auto 24px}
      .cta{display:flex;gap:12px;justify-content:center;flex-wrap:wrap}.btn{display:inline-block;padding:14px 26px;border-radius:12px;font-weight:700;text-decoration:none}
      .btn.primary{background:#3b82f6;color:#fff}.btn.ghost{border:1px solid #3b5b8c;color:#eef3ff}
      .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:14px;margin:28px 0}
      .card{background:#11223d;border:1px solid #1e3a63;border-radius:14px;padding:16px}.card h2,.card h3{margin:0 0 6px;font-size:18px}.card p{margin:0;color:#b8c7e3;font-size:15px}
      .plans ul{margin:8px 0 0;padding-inline-start:18px;color:#c7d6f2}.note{font-size:13px;color:#8aa0c4;text-align:center;margin:24px 0}
      .install{text-align:center;margin:28px 0}.install h2{margin:0 0 6px}.install .grid{text-align:start;margin:16px 0}.install ol{margin:8px 0 0;padding-inline-start:20px;color:#c7d6f2}
      .langs{font-size:13px;line-height:2;color:#8aa0c4}.langs a{margin-inline-end:10px;white-space:nowrap}
      footer{border-top:1px solid #1e3a63;margin-top:28px;padding-top:16px;font-size:13px;color:#8aa0c4}
    </style>
  </head>
  <body>
    <div class="wrap">
      <header>
        <a class="brand" href="${app("")}"><img src="/app-icon-192.png" alt="" width="40" height="40">BabyCam.io</a>
        <nav><a href="${app("install")}">${esc(installLabel)}</a> · <a href="${app("login")}">${esc(t("login"))}</a> · <a href="${app("pricing")}">${esc(t("pricing"))}</a></nav>
      </header>
      <section class="hero">
        <h1>${esc(t("heroTitle"))}<small>${esc(t("heroTitleSub"))}</small></h1>
        <p class="lead">${esc(desc)}</p>
        <div class="cta">
          <a class="btn primary" href="${app("signup")}">${esc(t("startFree"))}</a>
          <a class="btn ghost" href="${app("install")}">📲 ${esc(installLabel)}</a>
          <a class="btn ghost" href="${app("login")}">${esc(t("signIn"))}</a>
        </div>
      </section>
      <section class="grid">
        ${FEATURES.map(([h, d, icon]) => `<div class="card"><h2>${icon} ${esc(t(h))}</h2><p>${esc(t(d))}</p></div>`).join("\n        ")}
      </section>
      <section class="grid plans">
        <div class="card"><h3>${esc(p("free"))}</h3><p>${esc(p("adSupported"))}</p><ul>${freeFeatures.map((f) => `<li>${esc(f)}</li>`).join("")}</ul></div>
        <div class="card"><h3>${esc(p("pro"))} ⭐</h3><p>${esc(p("noAdsEver"))}</p><ul>${proFeatures.map((f) => `<li>${esc(f)}</li>`).join("")}</ul></div>
      </section>
      ${howTo ? howTo.html.replace("</section>", `<div class="cta"><a class="btn primary" href="${app("install")}">📲 ${esc(installLabel)}</a></div>\n      </section>`) : ""}
      <div class="cta"><a class="btn primary" href="${app("signup")}">${esc(p("getStartedFree"))}</a></div>
      <p class="note">${esc(t("disclaimerBanner"))}</p>
      <footer>
        <div class="langs">🌐 ${langLinks}</div>
        <p>${esc(String(t("copyright")).replace("{{year}}", String(new Date().getFullYear())))} · <a href="/terms">${esc(t("terms"))}</a> · <a href="/privacy">${esc(t("privacy"))}</a> · <a href="/guides">Guides</a> · <a href="mailto:ceo@babycam.io">ceo@babycam.io</a></p>
      </footer>
    </div>
  </body>
</html>
`;
};

let written = 0;
for (const lang of langs) {
  if (lang === "en") continue; // English is served by the app shell at "/"
  const dir = path.join(DIST, lang);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "index.html"), page(lang));
  written++;
}

// English static page too, at /en/, for crawlers that prefer a language path.
fs.mkdirSync(path.join(DIST, "en"), { recursive: true });
fs.writeFileSync(path.join(DIST, "en", "index.html"), page("en").replace(`<link rel="canonical" href="${SITE}/">`, `<link rel="canonical" href="${SITE}/">`));

// hreflang links in the SPA shell (the English home page).
const shellPath = path.join(DIST, "index.html");
if (fs.existsSync(shellPath)) {
  let shell = fs.readFileSync(shellPath, "utf8");
  // Public app pages get their own title, description and canonical (served via vercel.json rewrites).
  fs.mkdirSync(path.join(DIST, "seo"), { recursive: true });
  for (const route of ROUTES) fs.writeFileSync(path.join(DIST, "seo", `${route.path}.html`), routeShell(shell, route));
  fs.writeFileSync(path.join(DIST, "seo", "share.html"), shareShell(shell));
  if (!shell.includes('hreflang="x-default"')) {
    shell = shell.replace('<link rel="canonical" href="https://babycam.io/" />', `<link rel="canonical" href="https://babycam.io/" />\n    ${alternates}`);
    fs.writeFileSync(shellPath, shell);
  }
}

// How-to guides (English) at /guides and /guides/<slug>.
fs.mkdirSync(path.join(DIST, "guides"), { recursive: true });
fs.writeFileSync(path.join(DIST, "guides", "index.html"), guidesIndex());
for (const g of GUIDES) fs.writeFileSync(path.join(DIST, "guides", `${g.slug}.html`), guidePage(g));

// Sitemap with hreflang alternates for every language page plus key app pages.
const today = new Date().toISOString().slice(0, 10);
const altXml = langs.map((c) => `    <xhtml:link rel="alternate" hreflang="${hreflangOf(c)}" href="${urlFor(c)}"/>`).join("\n")
  + `\n    <xhtml:link rel="alternate" hreflang="x-default" href="${SITE}/"/>`;
const langUrls = langs.map((c) => `  <url>\n    <loc>${urlFor(c)}</loc>\n    <lastmod>${today}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>${c === "en" ? "1.0" : "0.9"}</priority>\n${altXml}\n  </url>`);
const appUrls = [["pricing", "0.8"], ["signup", "0.7"], ["install", "0.7"], ["terms", "0.3"], ["privacy", "0.3"], ["disclaimer", "0.3"]]
  .map(([p, pr]) => `  <url>\n    <loc>${SITE}/${p}</loc>\n    <lastmod>${today}</lastmod>\n    <priority>${pr}</priority>\n  </url>`);
appUrls.push(...["guides", ...GUIDES.map((g) => `guides/${g.slug}`)]
  .map((p) => `  <url>\n    <loc>${SITE}/${p}</loc>\n    <lastmod>${today}</lastmod>\n    <priority>0.7</priority>\n  </url>`));
fs.writeFileSync(path.join(DIST, "sitemap.xml"),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${[...langUrls, ...appUrls].join("\n")}\n</urlset>\n`);

// IndexNow key file (Bing, Yandex, Seznam, Naver share it).
const INDEXNOW_KEY = "b4bycam10a7f3c2e9d4b8e6f1a0c5d7e";
fs.writeFileSync(path.join(DIST, `${INDEXNOW_KEY}.txt`), INDEXNOW_KEY);

console.log(`[seo] ${written + 1} language landing pages, sitemap with ${langUrls.length + appUrls.length} URLs`);

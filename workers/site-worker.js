// babycam.io on Cloudflare: serves the built site from the public GitHub branch cf-dist
// (pinned to a commit in SITE_REF), cached at Cloudflare's edge. Same routes and headers as vercel.json.
const REPO = "https://raw.githubusercontent.com/clyde6205/babycamio";
const LANGS = new Set("zh-Hant ceb ckb haw hil ilo af am ar as az be bg bn bs ca cs cy da de dv el eo es et eu fa fi fr fy ga gd gl gu ha he hi hr ht hu hy id ig is it ja jv ka kk km kn ko ku ky lb lo lt lv mg mi mk ml mn mr ms mt my nb ne nl ny om or pa pl ps pt qu ro ru rw sd si sk sl sm sn so sq sr st su sv sw ta te tg th ti tk tl tr tt ug uk ur uz vi xh yi yo zh zu en".split(" "));
const SEO = new Set(["pricing", "install", "signup", "terms", "privacy", "disclaimer"]);
const TYPES = {
  html: "text/html; charset=utf-8", js: "application/javascript; charset=utf-8", mjs: "application/javascript; charset=utf-8",
  css: "text/css; charset=utf-8", json: "application/json; charset=utf-8", webmanifest: "application/manifest+json; charset=utf-8",
  xml: "application/xml; charset=utf-8", txt: "text/plain; charset=utf-8", svg: "image/svg+xml", png: "image/png",
  jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif", ico: "image/x-icon", avif: "image/avif",
  mp4: "video/mp4", webm: "video/webm", mp3: "audio/mpeg", wav: "audio/wav", woff: "font/woff", woff2: "font/woff2",
  ttf: "font/ttf", wasm: "application/wasm", map: "application/json",
};
const SECURITY = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "X-Frame-Options": "DENY",
  "Permissions-Policy": "camera=(self), microphone=(self), geolocation=()",
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
};

function target(pathname) {
  const p = decodeURIComponent(pathname).replace(/\/{2,}/g, "/");
  const seg = p.replace(/^\/|\/$/g, "");
  if (LANGS.has(seg)) return { file: `${seg}/index.html`, spa: false };
  if (SEO.has(seg)) return { file: `seo/${seg}.html`, spa: false };
  if (seg === "") return { file: "index.html", spa: false };
  // How-to guides (static pages).
  if (seg === "guides") return { file: "guides/index.html", spa: false, fallback: "index.html" };
  if (/^guides\/[a-z0-9-]+$/.test(seg)) return { file: `${seg}.html`, spa: false, fallback: "index.html" };
  // Private shared camera links: invite preview for chat apps, never indexed.
  if (/^(viewer|invite-camera)\/[^/]+$/.test(seg)) return { file: "seo/share.html", spa: false, fallback: "index.html" };
  const last = seg.split("/").pop();
  if (last.includes(".")) return { file: seg, spa: true };
  return { file: "index.html", spa: false };
}

function cacheControl(file) {
  if (file.startsWith("assets/")) return "public, max-age=31536000, immutable";
  if (/(^|\/)(index\.html|sw\.js|manifest\.webmanifest)$/.test(file) || file.endsWith(".html")) return "no-cache";
  if (file.startsWith("locales/")) return "public, max-age=300";
  return "public, max-age=3600";
}

async function fromGithub(ref, file) {
  const ttl = file.startsWith("assets/") ? 31536000 : 600;
  return fetch(`${REPO}/${ref}/${file.split("/").map(encodeURIComponent).join("/")}`, { cf: { cacheEverything: true, cacheTtl: ttl } });
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.hostname === "www.babycam.io") return Response.redirect(`https://babycam.io${url.pathname}${url.search}`, 308);
    if (req.method !== "GET" && req.method !== "HEAD") return new Response("Method not allowed", { status: 405 });
    const ref = env.SITE_REF || "cf-dist";
    let { file, spa, fallback } = target(url.pathname);
    let res = await fromGithub(ref, file);
    if (res.status === 404 && (spa || fallback)) { file = fallback || "index.html"; res = await fromGithub(ref, file); }
    if (!res.ok) return new Response("Not found", { status: 404, headers: SECURITY });
    const ext = file.split(".").pop().toLowerCase();
    const headers = new Headers(SECURITY);
    headers.set("Content-Type", TYPES[ext] || "application/octet-stream");
    headers.set("Cache-Control", cacheControl(file));
    if (file === "sw.js") headers.set("Service-Worker-Allowed", "/");
    return new Response(req.method === "HEAD" ? null : res.body, { status: 200, headers });
  },
};

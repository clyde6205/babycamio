// BabyCam.io keep-alive (Cloudflare Worker "babycam-supabase-monitor", cron every 6 hours).
// Supabase's free plan pauses a project after about 7 days without API activity. Every run makes
// real requests to the project from outside: the sign-in server's health check and a database
// read through the REST API (public app_settings, readable by anyone). GET /health runs it on demand.
// The URL and publishable (anon) key are public values, already shipped inside the app itself.
const PROJECT_URL = "https://vuomcmimoufowgwgmsbb.supabase.co";
const ANON_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZ1b21jbWltb3Vmb3dnd2dtc2JiIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU1MTQ4NDUsImV4cCI6MjExMTA5MDg0NX0._-sQ_80u6Wtw3BWR5tUA1Op6qqKFwlDqVwcA7-d64RA";

async function hit(name, path) {
  const started = Date.now();
  try {
    const r = await fetch(PROJECT_URL + path, {
      headers: { apikey: ANON_KEY, Authorization: `Bearer ${ANON_KEY}`, "user-agent": "BabyCam-KeepAlive/2.0" },
      signal: AbortSignal.timeout(20000),
    });
    const body = await r.text();
    return { name, status: r.status, ok: r.ok, ms: Date.now() - started, excerpt: body.slice(0, 120) };
  } catch (e) {
    return { name, ok: false, ms: Date.now() - started, error: String(e) };
  }
}

async function keepAlive() {
  const checks = await Promise.all([
    hit("auth", "/auth/v1/health"),
    hit("database", "/rest/v1/app_settings?select=setting_key&limit=1"),
  ]);
  const out = { checked_at: new Date().toISOString(), ok: checks.every((c) => c.ok), checks };
  console.log("BABYCAM_KEEPALIVE", JSON.stringify(out));
  return out;
}

export default {
  async fetch(request) {
    if (new URL(request.url).pathname === "/health") return Response.json({ monitor: "BabyCam keep-alive", ...(await keepAlive()) });
    return new Response("BabyCam keep-alive running every 6 hours. GET /health runs it now.");
  },
  async scheduled(_event, _env, ctx) {
    ctx.waitUntil(keepAlive());
  },
};

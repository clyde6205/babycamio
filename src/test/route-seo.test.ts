import shell from "../../index.html?raw";
import vercel from "../../vercel.json";
import { ROUTES, routeShell } from "../../scripts/route-seo.mjs";

describe("per-route SEO head tags", () => {
  it.each(ROUTES)("/$path gets its own title, description and canonical", (route) => {
    const html = routeShell(shell, route);
    expect(html).toContain(`<link rel="canonical" href="https://babycam.io/${route.path}"`);
    expect(html).toContain(`<meta property="og:url" content="https://babycam.io/${route.path}"`);
    expect(html).not.toContain('<link rel="canonical" href="https://babycam.io/" />');
    expect(html).toContain("<title>" + route.title.replace(/&/g, "&amp;") + "</title>");
    expect(html).toContain('<script type="module"');
    expect(route.title.length).toBeLessThanOrEqual(75);
    expect(route.description.length).toBeGreaterThanOrEqual(50);
    expect(route.description.length).toBeLessThanOrEqual(160);
  });

  it("never claims end-to-end encryption", () => {
    for (const r of ROUTES) expect(`${r.title} ${r.description}`).not.toMatch(/end-to-end|e2e/i);
  });

  it("drops the home page's language alternates", () => {
    const withAlt = shell.replace("</head>", '<link rel="alternate" hreflang="es" href="https://babycam.io/es/">\n</head>');
    expect(routeShell(withAlt, ROUTES[0])).not.toContain('hreflang="es"');
  });

  it("vercel.json serves each route page before the SPA fallback", () => {
    const rewrites: { source: string; destination: string }[] = vercel.rewrites;
    const idx = rewrites.findIndex((r) => r.destination === "/seo/:page.html");
    const fallback = rewrites.findIndex((r) => r.source === "/(.*)");
    expect(idx).toBeGreaterThanOrEqual(0);
    expect(idx).toBeLessThan(fallback);
    for (const r of ROUTES) expect(rewrites[idx].source).toContain(r.path);
  });
});

describe("shared camera links (QR / chat apps)", () => {
  it("preview as a live camera invite, not the home page, and are never indexed", async () => {
    const { shareShell, SHARE_META } = await import("../../scripts/route-seo.mjs");
    const html = shareShell(shell);
    expect(html).toContain("<title>" + SHARE_META.title + "</title>");
    expect(html).toContain(`<meta property="og:title" content="${SHARE_META.title}"`);
    expect(html).toContain(`<meta property="og:description" content="${SHARE_META.description}"`);
    expect(html).toContain('<meta name="robots" content="noindex, nofollow"');
    expect(html).toContain('<script type="module"');
    expect(`${SHARE_META.title} ${SHARE_META.description}`).not.toMatch(/end-to-end|e2e/i);
  });

  it("vercel.json and the Cloudflare worker serve that page for viewer and camera-invite links", async () => {
    const rewrites: { source: string; destination: string }[] = vercel.rewrites;
    const idx = rewrites.findIndex((r) => r.destination === "/seo/share.html");
    const fallback = rewrites.findIndex((r) => r.source === "/(.*)");
    expect(idx).toBeGreaterThanOrEqual(0);
    expect(idx).toBeLessThan(fallback);
    const worker = (await import("../../workers/site-worker.js")).default;
    const requested: string[] = [];
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async (u: string) => { requested.push(String(u).split("/").slice(-2).join("/")); return new Response("<html></html>", { status: 200 }); }) as typeof fetch;
    try {
      for (const p of ["/viewer/abc-123", "/invite-camera/abc", "/dashboard", "/guides", "/guides/old-phone-baby-monitor"]) {
        const res = await worker.fetch(new Request(`https://babycam.io${p}`), { SITE_REF: "test" });
        expect(res.status).toBe(200);
      }
    } finally {
      globalThis.fetch = realFetch;
    }
    expect(requested).toEqual(["seo/share.html", "seo/share.html", "test/index.html", "guides/index.html", "guides/old-phone-baby-monitor.html"]);
  });
});

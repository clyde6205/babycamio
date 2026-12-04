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

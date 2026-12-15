/// <reference types="node" />
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (f: string) => fs.readFileSync(path.join(root, f), "utf8");
const bytes = (f: string) => fs.statSync(path.join(root, "public", f)).size;

// Every language landing page shows this logo at 40px, so it must stay small.
describe("landing page images", () => {
  const prerender = read("scripts/seo-prerender.mjs");
  const shell = read("index.html");

  it("keeps the language page logo light", () => {
    const logo = prerender.match(/<a class="brand"[^>]*><img src="\/([^"]+)"/)?.[1];
    expect(logo).toBeTruthy();
    expect(bytes(logo!)).toBeLessThan(50_000);
  });

  // Chat apps can skip link previews when the image is heavy.
  it.each([["language pages", prerender], ["app shell", shell]])("uses a light 1200x630 share image on %s", (_name, html) => {
    const images = [...html.matchAll(/(?:og:image|twitter:image)" content="[^"]*\/([^"/]+)"/g)].map((m) => m[1]);
    expect(images.length).toBeGreaterThanOrEqual(2);
    for (const img of images) expect(bytes(img)).toBeLessThan(300_000);
    expect(html).toContain('property="og:image:width" content="1200"');
    expect(html).toContain('property="og:image:height" content="630"');
  });
});

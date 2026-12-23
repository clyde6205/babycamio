import fs from "node:fs";
import path from "node:path";
import { DESC_MAX, TITLE_MAX, seoDescription, seoTitle } from "../../scripts/seo-text.mjs";

const LOCALES = path.resolve(__dirname, "../../public/locales");
const en = JSON.parse(fs.readFileSync(path.join(LOCALES, "en/translation.json"), "utf8"));
const langs = fs.readdirSync(LOCALES).filter((c) => fs.existsSync(path.join(LOCALES, c, "translation.json")));
const len = (s: string) => [...s].length;

describe("language landing page titles and descriptions", () => {
  it("keeps short titles whole and drops the subtitle from long ones", () => {
    expect(seoTitle("Baby Monitor", "Any Phone")).toBe("Baby Monitor — Any Phone | BabyCam.io");
    expect(seoTitle(en.landing.heroTitle, en.landing.heroTitleSub)).toBe(`${en.landing.heroTitle} | BabyCam.io`);
  });

  it("cuts long descriptions at a sentence end", () => {
    const first = "Turn any spare phone into a live baby camera and watch from anywhere you are today.";
    const long = `${first} ${"Cry and motion alerts reach your phone on Wi-Fi or mobile data. ".repeat(3)}`;
    expect(seoDescription(long)).toBe(`${first} Cry and motion alerts reach your phone on Wi-Fi or mobile data.`);
    expect(seoDescription("Lorem ipsum dolor sit amet。".repeat(10))).toMatch(/。$/);
    expect(seoDescription("Short text.")).toBe("Short text.");
    const noStop = "word ".repeat(60);
    const cut = seoDescription(noStop);
    expect(len(cut)).toBeLessThanOrEqual(DESC_MAX);
    expect(cut.endsWith("word…")).toBe(true);
  });

  it.each(langs)("%s fits in search results", (lang) => {
    const d = JSON.parse(fs.readFileSync(path.join(LOCALES, lang, "translation.json"), "utf8"));
    const g = (k: string) => d.landing?.[k] ?? en.landing[k];
    const title = seoTitle(g("heroTitle"), g("heroTitleSub"));
    const desc = seoDescription(g("heroDesc"));
    expect(title.endsWith("| BabyCam.io")).toBe(true);
    // A title only runs long when the main heading alone is long; it is never cut mid-word.
    if (len(title) > TITLE_MAX) expect(title).toBe(`${g("heroTitle")} | BabyCam.io`);
    expect(len(desc)).toBeGreaterThan(20);
    expect(len(desc)).toBeLessThanOrEqual(DESC_MAX);
  });
});

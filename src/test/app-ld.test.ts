import { describe, expect, it } from "vitest";
import { appGraph, withAppLd } from "../../scripts/app-ld.mjs";
import shell from "../../index.html?raw";
import en from "../../public/locales/en/translation.json";

const graphOf = (html: string) => {
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  expect(blocks).toHaveLength(1);
  return JSON.parse(blocks[0][1])["@graph"] as Record<string, unknown>[];
};

describe("English home page structured data", () => {
  const html = withAppLd(shell, en);
  const graph = graphOf(html);
  const app = graph.find((n) => n["@type"] === "SoftwareApplication") as Record<string, unknown>;

  it("lists every platform, not only Android", () => {
    expect(String(app.operatingSystem)).toMatch(/iOS/);
    expect(String(app.operatingSystem)).toMatch(/Android/);
    expect(graph.some((n) => n["@type"] === "MobileApplication")).toBe(false);
  });

  it("shows the free trial and both Pro prices the pricing page shows", () => {
    const prices = (app.offers as { price: string }[]).map((o) => o.price);
    expect(prices).toEqual(["0", "10.97", "99.00"]);
  });

  it("adds HowTo install steps in English from the translation file", () => {
    const howTo = graph.find((n) => n["@type"] === "HowTo") as { step: { text: string }[] };
    expect(howTo.step.map((s) => s.text)).toEqual([
      en.install.iosStep1, en.install.iosStep2, en.install.iosStep3,
      en.install.androidStep1, en.install.androidStep2, en.install.androidStep3,
    ]);
  });

  it("keeps the support contact and never claims end-to-end encryption", () => {
    expect(html).toContain("ceo@babycam.io");
    expect(JSON.stringify(graph)).not.toMatch(/end-to-end|e2e/i);
  });

  it("is the same graph the language pages use", () => {
    const g = appGraph({ lang: "en", inLanguage: "en", pageUrl: "https://babycam.io/", desc: "d", freeName: "Free Trial", howToLd: null });
    expect(g["@graph"].map((n: { "@type": string }) => n["@type"])).toEqual(["WebPage", "SoftwareApplication", "Organization"]);
  });
});

import { describe, expect, it } from "vitest";
import { txKey } from "@/lib/tx";
import en from "../../public/locales/en/translation.json";

const sources = import.meta.glob<string>("../**/*.tsx", { eager: true, query: "?raw", import: "default" });

describe("plain-English UI text", () => {
  const txt = (en as { txt?: Record<string, string> }).txt ?? {};
  const used: string[] = [];
  for (const code of Object.values(sources)) {
    for (const m of code.matchAll(/\bT\(("(?:[^"\\]|\\.)*")/g)) used.push(JSON.parse(m[1]));
  }

  it("finds converted text in the app", () => expect(used.length).toBeGreaterThan(200));

  it("has every T(\"…\") sentence in the English file (run scripts/i18n-extract.py sync)", () => {
    const missing = used.filter((s) => txt[txKey(s).slice(4)] !== s);
    expect(missing).toEqual([]);
  });
});

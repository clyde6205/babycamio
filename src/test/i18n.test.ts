import { describe, expect, it } from "vitest";
import { ALL_LANGUAGES, EXTRA_LANGUAGES, LANGUAGES, toSupportedLanguage } from "@/i18n";

const files = import.meta.glob<Record<string, unknown>>("../../public/locales/*/translation.json", {
  eager: true,
  import: "default",
});

const flat = (obj: Record<string, unknown>, prefix = ""): Record<string, string> =>
  Object.entries(obj).reduce((acc, [key, value]) => {
    const full = prefix ? `${prefix}.${key}` : key;
    return typeof value === "object" && value !== null && !Array.isArray(value)
      ? { ...acc, ...flat(value as Record<string, unknown>, full) }
      : { ...acc, [full]: Array.isArray(value) ? value.join("|") : String(value) };
  }, {} as Record<string, string>);

const locales = Object.fromEntries(
  Object.entries(files).map(([path, data]) => [path.split("/").slice(-2, -1)[0], flat(data)]),
);
const english = locales.en;

describe("translations", () => {
  it("ships every curated language with every English key", () => {
    for (const { code } of LANGUAGES) {
      for (const key of Object.keys(english)) expect(locales[code]?.[key], `${code} missing ${key}`).toBeDefined();
    }
  });

  it("offers more than 20 languages and only ones that ship a file", () => {
    expect(ALL_LANGUAGES.length).toBeGreaterThan(20);
    for (const { code } of EXTRA_LANGUAGES) expect(locales[code], code).toBeDefined();
  });

  it.each(Object.keys(locales))("%s keeps every {{placeholder}} and list length", (lang) => {
    for (const [key, value] of Object.entries(locales[lang])) {
      const source = english[key];
      expect(source, `${lang} has unknown key ${key}`).toBeDefined();
      for (const placeholder of source.match(/{{\s*\w+\s*}}/g) ?? []) expect(value, `${lang}.${key}`).toContain(placeholder);
      expect(value.split("|").length, `${lang}.${key} list length`).toBe(source.split("|").length);
    }
  });

  it("maps browser language tags onto supported languages", () => {
    expect(toSupportedLanguage("pt-BR")).toBe("pt");
    expect(toSupportedLanguage("fil-PH")).toBe("tl");
    expect(["zh-Hant", "zh"]).toContain(toSupportedLanguage("zh-TW"));
    expect(toSupportedLanguage("xx-YY")).toBe("en");
  });
});

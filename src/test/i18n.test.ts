import { describe, expect, it } from "vitest";

// Loaded through Vite so the test needs no Node APIs and passes the app typecheck.
const files = import.meta.glob<Record<string, unknown>>("../../public/locales/*/translation.json", {
  eager: true,
  import: "default",
});

const flat = (obj: Record<string, unknown>, prefix = ""): Record<string, string> =>
  Object.entries(obj).reduce((acc, [key, value]) => {
    const full = prefix ? `${prefix}.${key}` : key;
    return typeof value === "object" && value !== null
      ? { ...acc, ...flat(value as Record<string, unknown>, full) }
      : { ...acc, [full]: String(value) };
  }, {} as Record<string, string>);

const locales = Object.fromEntries(
  Object.entries(files).map(([path, data]) => [path.split("/").slice(-2, -1)[0], flat(data)]),
);

describe("translations", () => {
  const languages = Object.keys(locales).sort();
  const english = locales.en;

  it("ships the 13 supported languages", () => {
    expect(languages).toEqual(["ar", "de", "en", "es", "fr", "hi", "ja", "ko", "pt", "ru", "sw", "tl", "zh"]);
  });

  it.each(languages)("%s has every English key and keeps interpolation variables", (lang) => {
    const strings = locales[lang];
    for (const [key, value] of Object.entries(english)) {
      expect(strings[key], `${lang} is missing ${key}`).toBeDefined();
      for (const variable of value.match(/{{\s*\w+\s*}}/g) ?? []) {
        expect(strings[key], `${lang}.${key} lost ${variable}`).toContain(variable.replace(/\s/g, ""));
      }
    }
  });
});

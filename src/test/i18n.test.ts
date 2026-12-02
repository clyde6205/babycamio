import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

const root = path.resolve(__dirname, "../../public/locales");
const flat = (obj: Record<string, unknown>, prefix = ""): Record<string, string> =>
  Object.entries(obj).reduce((acc, [key, value]) => {
    const full = prefix ? `${prefix}.${key}` : key;
    return typeof value === "object" && value !== null
      ? { ...acc, ...flat(value as Record<string, unknown>, full) }
      : { ...acc, [full]: String(value) };
  }, {} as Record<string, string>);

const load = (lang: string) => flat(JSON.parse(readFileSync(path.join(root, lang, "translation.json"), "utf8")));

describe("translations", () => {
  const languages = readdirSync(root);
  const english = load("en");

  it("ships the 13 supported languages", () => {
    expect(languages.sort()).toEqual(["ar", "de", "en", "es", "fr", "hi", "ja", "ko", "pt", "ru", "sw", "tl", "zh"]);
  });

  it.each(languages)("%s has every English key and keeps interpolation variables", (lang) => {
    const strings = load(lang);
    for (const [key, value] of Object.entries(english)) {
      expect(strings[key], `${lang} is missing ${key}`).toBeDefined();
      for (const variable of value.match(/{{\s*\w+\s*}}/g) ?? []) {
        expect(strings[key], `${lang}.${key} lost ${variable}`).toContain(variable.replace(/\s/g, ""));
      }
    }
  });
});

import i18n, { type BackendModule, type ReadCallback } from "i18next";
import { initReactI18next } from "react-i18next";
import LanguageDetector from "i18next-browser-languagedetector";
import { EXTRA_LANGUAGE_LIST } from "./i18n-languages";

// The 13 curated languages are bundled so they work offline and inside the Android app
// with zero network requests. Every other language is a static JSON file under
// public/locales/<code>/translation.json, fetched only when a user picks it, so adding
// languages never makes the app heavier for anyone else.
import en from "../public/locales/en/translation.json";
import es from "../public/locales/es/translation.json";
import fr from "../public/locales/fr/translation.json";
import pt from "../public/locales/pt/translation.json";
import de from "../public/locales/de/translation.json";
import zh from "../public/locales/zh/translation.json";
import ja from "../public/locales/ja/translation.json";
import ko from "../public/locales/ko/translation.json";
import ar from "../public/locales/ar/translation.json";
import hi from "../public/locales/hi/translation.json";
import sw from "../public/locales/sw/translation.json";
import tl from "../public/locales/tl/translation.json";
import ru from "../public/locales/ru/translation.json";

const bundled: Record<string, Record<string, unknown>> = { en, es, fr, pt, de, zh, ja, ko, ar, hi, sw, tl, ru };

export interface Language {
  code: string;
  /** Name in the language itself */
  name: string;
  /** English name, used for search */
  english: string;
}

/** Curated, fully reviewed languages first; the rest sorted by English name. */
export const LANGUAGES: Language[] = [
  { code: "en", name: "English", english: "English" },
  { code: "es", name: "Español", english: "Spanish" },
  { code: "fr", name: "Français", english: "French" },
  { code: "pt", name: "Português", english: "Portuguese" },
  { code: "de", name: "Deutsch", english: "German" },
  { code: "zh", name: "中文（简体）", english: "Chinese (Simplified)" },
  { code: "ja", name: "日本語", english: "Japanese" },
  { code: "ko", name: "한국어", english: "Korean" },
  { code: "ar", name: "العربية", english: "Arabic" },
  { code: "hi", name: "हिन्दी", english: "Hindi" },
  { code: "sw", name: "Kiswahili", english: "Swahili" },
  { code: "tl", name: "Filipino", english: "Filipino / Tagalog" },
  { code: "ru", name: "Русский", english: "Russian" },
];

// Each on-demand language becomes its own small hashed chunk; nothing loads until chosen.
const lazyLocales = import.meta.glob<{ default: Record<string, unknown> }>("../public/locales/*/translation.json");
const lazyLoaders: Record<string, () => Promise<{ default: Record<string, unknown> }>> = Object.fromEntries(
  Object.entries(lazyLocales)
    .map(([path, load]) => [path.split("/").slice(-2, -1)[0], load] as const)
    .filter(([code]) => !(code in bundled)),
);

/** On-demand languages that actually ship a translation file (so the menu never offers an empty one). */
export const EXTRA_LANGUAGES: Language[] = EXTRA_LANGUAGE_LIST.filter((language) => language.code in lazyLoaders);

export const ALL_LANGUAGES: Language[] = [...LANGUAGES, ...EXTRA_LANGUAGES];
const SUPPORTED = new Set(ALL_LANGUAGES.map((language) => language.code));

/** Common browser/OS codes that map onto a supported code. */
const ALIASES: Record<string, string> = {
  fil: "tl", iw: "he", in: "id", ji: "yi", no: "nb", nn: "nb",
  "zh-tw": "zh-Hant", "zh-hk": "zh-Hant", "zh-mo": "zh-Hant", "zh-hant": "zh-Hant",
  "zh-cn": "zh", "zh-sg": "zh", "zh-hans": "zh",
};

/** Maps any detected language tag (e.g. "pt-BR", "zh-TW", "fil-PH") to a supported code. */
export function toSupportedLanguage(tag: string | undefined | null): string {
  if (!tag) return "en";
  const lower = tag.toLowerCase();
  if (ALIASES[lower] && SUPPORTED.has(ALIASES[lower])) return ALIASES[lower];
  const exact = ALL_LANGUAGES.find((language) => language.code.toLowerCase() === lower);
  if (exact) return exact.code;
  const base = lower.split(/[-_]/)[0];
  if (ALIASES[base] && SUPPORTED.has(ALIASES[base])) return ALIASES[base];
  return SUPPORTED.has(base) ? base : "en";
}

export const RTL_LANGUAGES = ["ar", "he", "fa", "ur", "ps", "sd", "ckb", "yi", "dv", "ug"];

const lazyBackend: BackendModule = {
  type: "backend",
  init() { /* no options */ },
  read(language: string, _namespace: string, callback: ReadCallback) {
    if (bundled[language]) {
      callback(null, bundled[language]);
      return;
    }
    const load = lazyLoaders[language];
    if (!load) {
      callback(null, {});
      return;
    }
    load()
      .then((module) => callback(null, module.default))
      // Offline before the chunk was cached: i18next falls back to English key by key.
      .catch(() => callback(null, {}));
  },
};

i18n
  .use(lazyBackend)
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    // Bundled languages render instantly; the backend only runs for the on-demand ones.
    resources: Object.fromEntries(Object.entries(bundled).map(([code, data]) => [code, { translation: data }])),
    partialBundledLanguages: true,
    supportedLngs: [...SUPPORTED],
    load: "currentOnly",
    fallbackLng: "en",
    interpolation: { escapeValue: false },
    react: { useSuspense: false },
    detection: {
      order: ["querystring", "localStorage", "navigator", "htmlTag"],
      lookupQuerystring: "lng",
      caches: ["localStorage"],
      convertDetectedLanguage: (tag: string) => toSupportedLanguage(tag),
    },
  });

export default i18n;

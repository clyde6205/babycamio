import i18n from "@/i18n";

/**
 * Key for an English UI sentence: "txt.<slug>_<hash>". The same function exists in
 * scripts/i18n-extract.py so the English file and the code always agree.
 */
export function txKey(english: string): string {
  let h = 5381;
  for (let i = 0; i < english.length; i++) h = ((h * 33) ^ english.charCodeAt(i)) >>> 0;
  const slug = english
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40)
    .replace(/_+$/g, "");
  return `txt.${slug || "x"}_${h.toString(36)}`;
}

/** Translates a plain English UI sentence; falls back to the English itself. */
export function T(english: string, vars?: Record<string, unknown>): string {
  return i18n.t(txKey(english), { defaultValue: english, ...vars }) as string;
}

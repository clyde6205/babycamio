// Search-result friendly <title> and meta description for the language landing pages.
// Google shows about 60 characters of a title and about 155-160 of a description; longer
// text is cut mid-word with "...". The visible page keeps the full heading and text.

export const TITLE_MAX = 65;
export const DESC_MAX = 160;

const len = (s) => [...String(s)].length;
const BRAND = " | BabyCam.io";

/** "<main> — <sub> | BabyCam.io" when it fits, otherwise "<main> | BabyCam.io". */
export function seoTitle(main, sub) {
  const full = sub ? `${main} — ${sub}${BRAND}` : `${main}${BRAND}`;
  return len(full) <= TITLE_MAX ? full : `${main}${BRAND}`;
}

// Sentence ends in the scripts our languages use (Latin, Devanagari, Arabic, CJK, Ethiopic, Burmese, Khmer...).
const SENTENCE_END = /[.!?。！？।؟።။។]["”’)]?(?=\s|$)|[。！？]/gu;

/** The whole description when it fits, else as many full sentences as fit, else cut at a word. */
export function seoDescription(text, max = DESC_MAX) {
  const s = String(text ?? "").replace(/\s+/g, " ").trim();
  if (len(s) <= max) return s;
  let best = -1;
  for (const m of s.matchAll(SENTENCE_END)) {
    const end = m.index + m[0].length;
    if (len(s.slice(0, end)) <= max) best = end; else break;
  }
  if (best > 0 && len(s.slice(0, best)) >= 50) return s.slice(0, best).trim();
  const chars = [...s].slice(0, max - 1).join("");
  const space = chars.lastIndexOf(" ");
  return (space > max * 0.6 ? chars.slice(0, space) : chars).replace(/[\s,;:—–-]+$/u, "") + "…";
}

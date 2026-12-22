// Localized "install in 3 steps" section (iPhone + Android) for the static language landing pages,
// with HowTo structured data. Uses only strings the language already has: if any is missing the
// section is skipped, so a non-English page never shows English instructions.
const KEYS = ["title", "subtitle", "installNow", "iosTitle", "iosStep1", "iosStep2", "iosStep3", "androidTitle", "androidStep1", "androidStep2", "androidStep3"];

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function installHowTo(loc, inLanguage, pageUrl) {
  if (!loc || KEYS.some((k) => typeof loc[k] !== "string" || !loc[k].trim())) return null;
  const ios = [loc.iosStep1, loc.iosStep2, loc.iosStep3];
  const android = [loc.androidStep1, loc.androidStep2, loc.androidStep3];
  const list = (title, steps) => `<div class="card"><h3>${esc(title)}</h3><ol>${steps.map((s) => `<li>${esc(s)}</li>`).join("")}</ol></div>`;
  const html = `<section id="install" class="install">
        <h2>📲 ${esc(loc.title)}</h2>
        <p class="lead">${esc(loc.subtitle)}</p>
        <div class="grid">${list(loc.iosTitle, ios)}${list(loc.androidTitle, android)}</div>
      </section>`;
  const ld = {
    "@type": "HowTo",
    "@id": `${pageUrl}#install`,
    name: loc.installNow,
    description: loc.subtitle,
    inLanguage,
    totalTime: "PT1M",
    estimatedCost: { "@type": "MonetaryAmount", currency: "USD", value: "0" },
    step: [...ios, ...android].map((text, i) => ({ "@type": "HowToStep", position: i + 1, name: text, text, url: `${pageUrl}#install` })),
  };
  return { html, ld };
}

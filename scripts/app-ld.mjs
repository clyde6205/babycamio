// Structured data (JSON-LD) for BabyCam.io pages: the app with its trial and Pro offers, the
// organization with its support contact, and optional HowTo install steps. Used by the static
// language pages and, at build time, by the English home page shell (index.html).
import { installHowTo } from "./install-howto.mjs";

const SITE = "https://babycam.io";

export function appGraph({ inLanguage, pageUrl, title, desc, freeName, howToLd }) {
  return {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "WebPage", "@id": pageUrl, url: pageUrl, ...(title ? { name: title } : {}), description: desc, inLanguage },
      {
        "@type": "SoftwareApplication", name: "BabyCam.io", applicationCategory: "LifestyleApplication",
        operatingSystem: "Android, iOS, Windows, macOS, Web", url: pageUrl, description: desc, inLanguage,
        offers: [
          { "@type": "Offer", price: "0", priceCurrency: "USD", name: freeName, description: "60-day free trial", eligibleDuration: { "@type": "QuantitativeValue", value: 60, unitCode: "DAY" } },
          { "@type": "Offer", price: "10.97", priceCurrency: "USD", name: "BabyCam Pro (monthly)", url: `${SITE}/pricing` },
          { "@type": "Offer", price: "99.00", priceCurrency: "USD", name: "BabyCam Pro (yearly)", url: `${SITE}/pricing` },
        ],
        image: `${SITE}/og-image.jpg`,
        publisher: { "@id": `${SITE}/#org` },
      },
      {
        "@type": "Organization", "@id": `${SITE}/#org`, name: "BabyCam.io", url: SITE, logo: `${SITE}/app-icon-512.png`, email: "ceo@babycam.io",
        contactPoint: [{ "@type": "ContactPoint", contactType: "customer support", email: "ceo@babycam.io", availableLanguage: ["English", "Filipino", "Spanish"] }],
        sameAs: ["https://facebook.com/babycam.io", "https://instagram.com/babycam.io", "https://x.com/babycamio"],
      },
      ...(howToLd ? [howToLd] : []),
    ],
  };
}

export const ldScript = (ld) => `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>`;

// Replaces the home page shell's hand-written JSON-LD (which listed the app as Android-only with a
// single $0 offer) with the full graph. The install steps point at /install, which shows them.
export function withAppLd(shell, en, { webPage = true } = {}) {
  const desc = (shell.match(/<meta name="description" content="([^"]*)"/) || [])[1] || en.landing?.heroDesc || "";
  const title = (shell.match(/<title>([^<]*)<\/title>/) || [])[1];
  const howTo = installHowTo(en.install, "en", `${SITE}/install`);
  const ld = appGraph({ inLanguage: "en", pageUrl: `${SITE}/`, title, desc, freeName: en.pricing?.free || "Free Trial", howToLd: howTo?.ld });
  if (!webPage) ld["@graph"] = ld["@graph"].filter((n) => n["@type"] !== "WebPage");
  return shell.replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/, ldScript(ld));
}

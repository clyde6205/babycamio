// Per-route <head> tags for public app pages (/pricing, /install, ...).
// Without this every route served the home page's title, description and
// canonical (https://babycam.io/), so search engines treated them as
// duplicates of the home page and did not index them.
export const SITE = "https://babycam.io";

export const ROUTES = [
  {
    path: "pricing",
    title: "Pricing — 60-Day Free Trial & BabyCam Pro Plans | BabyCam.io",
    description:
      "Try BabyCam free for 60 days, then go Pro for unlimited rooms, no ads, AI cry detection and two-way audio. Pay by card or PayPal.",
  },
  {
    path: "install",
    title: "Install the BabyCam App — Baby Monitor for Any Phone | BabyCam.io",
    description:
      "Install BabyCam in seconds from your browser — no app store needed. 60-day free trial. Works on iPhone, Android and computers.",
  },
  {
    path: "signup",
    title: "Create Your Free Account — Turn Any Phone into a Baby Monitor | BabyCam.io",
    description:
      "Start a 60-day free trial and turn a spare phone into a live baby monitor with video, cry and motion alerts. Watch from any phone or computer.",
  },
  { path: "terms", title: "Terms of Service | BabyCam.io", description: "The terms for using BabyCam.io, the phone-based baby monitor." },
  { path: "privacy", title: "Privacy Policy | BabyCam.io", description: "How BabyCam.io handles your account, video streams and personal data." },
  { path: "disclaimer", title: "Disclaimer | BabyCam.io", description: "BabyCam.io is a monitoring aid and does not replace adult supervision. Read the full disclaimer." },
];

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const setAttr = (html, re, value, label) => {
  if (!re.test(html)) throw new Error(`[route-seo] ${label} not found in app shell`);
  return html.replace(re, (_m, pre, _old, post) => `${pre}${esc(value)}${post}`);
};

/** Returns a copy of the built app shell with the route's own title, description, canonical and social tags. */
export function routeShell(shell, { path, title, description }) {
  const url = `${SITE}/${path}`;
  let html = shell.replace(/<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`);
  html = setAttr(html, /(<meta name="description" content=")([^"]*)(")/, description, "description");
  html = setAttr(html, /(<link rel="canonical" href=")([^"]*)(")/, url, "canonical");
  html = setAttr(html, /(<meta property="og:url" content=")([^"]*)(")/, url, "og:url");
  html = setAttr(html, /(<meta property="og:title" content=")([^"]*)(")/, title, "og:title");
  html = setAttr(html, /(<meta property="og:description" content=")([^"]*)(")/, description, "og:description");
  html = setAttr(html, /(<meta name="twitter:title" content=")([^"]*)(")/, title, "twitter:title");
  html = setAttr(html, /(<meta name="twitter:description" content=")([^"]*)(")/, description, "twitter:description");
  // Language alternates belong to the home page only.
  html = html.replace(/\s*<link rel="alternate" hreflang="[^"]*" href="[^"]*">/g, "");
  return html;
}

// Shared camera links (/viewer/<token>, /invite-camera/<token>) are pasted into WhatsApp, Messenger,
// Viber, LINE, Telegram, SMS… and opened from QR codes. Their preview card should say what the link
// is, and these private links must never be indexed by search engines.
export const SHARE_META = {
  title: "Watch my baby camera live — BabyCam.io",
  description: "Tap to watch the live baby camera. Opens in your browser — no app or sign-up needed.",
};

/** App shell for private shared camera links: invite preview text and noindex. */
export function shareShell(shell) {
  let html = shell.replace(/<title>[^<]*<\/title>/, `<title>${esc(SHARE_META.title)}</title>`);
  html = setAttr(html, /(<meta name="description" content=")([^"]*)(")/, SHARE_META.description, "description");
  html = setAttr(html, /(<meta property="og:title" content=")([^"]*)(")/, SHARE_META.title, "og:title");
  html = setAttr(html, /(<meta property="og:description" content=")([^"]*)(")/, SHARE_META.description, "og:description");
  html = setAttr(html, /(<meta name="twitter:title" content=")([^"]*)(")/, SHARE_META.title, "twitter:title");
  html = setAttr(html, /(<meta name="twitter:description" content=")([^"]*)(")/, SHARE_META.description, "twitter:description");
  html = html.replace(/\s*<link rel="alternate" hreflang="[^"]*" href="[^"]*">/g, "");
  html = html.replace(/\s*<meta name="robots" content="[^"]*"\s*\/?>/g, "");
  return html.replace("</head>", '    <meta name="robots" content="noindex, nofollow" />\n  </head>');
}

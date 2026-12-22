// Helpful how-to guides, prerendered as static pages at /guides/<slug>. They answer the questions
// parents actually search for ("use an old phone as a baby monitor", "baby monitor without Wi-Fi",
// "let grandparents watch the baby"), and each one leads to the 60-day free trial.
// Keep every claim true to what BabyCam.io does today; never claim end-to-end encryption.
export const SITE = "https://babycam.io";
export const GUIDES_UPDATED = "2026-12-22";

export const GUIDES = [
  {
    slug: "old-phone-baby-monitor",
    title: "How to Use an Old Phone as a Baby Monitor (Step by Step)",
    description: "Turn a spare Android phone or iPhone into a live video baby monitor in about two minutes — no extra hardware, no app store needed.",
    sections: [
      ["What you need", [
        "A spare phone or tablet to act as the camera. Almost any phone from the last 6–7 years with a working camera and browser is enough.",
        "A second phone, tablet or computer to watch from — usually the phone you carry every day.",
        "Wi-Fi or mobile data on both devices. They do not need to be on the same network.",
        "A charger for the camera phone, because streaming video all night uses battery.",
      ]],
      ["Step 1 — Create your BabyCam.io account", [
        "Open babycam.io on the phone you carry and tap Start 60-Day Free Trial. Confirm your email from the message we send you.",
        "You can install BabyCam.io straight from the browser (Install page) so it opens like an app — there is no app store download.",
      ]],
      ["Step 2 — Turn the spare phone into the camera", [
        "On the spare phone, open babycam.io, sign in with the same account and add a camera room (for example “Nursery”).",
        "Allow camera and microphone access when the browser asks. The phone now streams live video and sound.",
        "Place it 1–2 metres from the crib, out of the baby’s reach, with the cable secured away from the crib. Lean it on a shelf or use a cheap phone stand.",
      ]],
      ["Step 3 — Watch from anywhere", [
        "On your everyday phone, open BabyCam.io and tap the camera room to watch live. Because video goes over the internet, this works across the house or across the world.",
        "Turn on cry and motion alerts so you are notified when something changes, and use two-way audio to talk to your baby.",
      ]],
      ["Tips for a reliable night", [
        "Keep the camera phone plugged in and turn on Do Not Disturb so calls and notifications do not interrupt the stream.",
        "Point the camera away from bright windows; a small night light helps the picture in a dark room.",
        "If Wi-Fi is weak in the nursery, the camera can use mobile data instead.",
        "BabyCam.io is a monitoring aid, not a medical device — it does not replace adult supervision or safe-sleep practices.",
      ]],
    ],
    faq: [
      ["Is an old phone good enough as a baby camera?", "Yes. Most phones from the last several years have a camera and browser good enough for HD live video. The main requirement is keeping it charged."],
      ["Do both phones need to be on the same Wi-Fi?", "No. BabyCam.io streams over the internet, so the camera and the viewer can be on different Wi-Fi networks or on mobile data."],
      ["How much does it cost?", "New accounts get a 60-day free trial. After that, BabyCam Pro is US$10.97 per month or US$99 per year."],
    ],
  },
  {
    slug: "baby-monitor-without-wifi",
    title: "Baby Monitor Without Wi-Fi: Watching Over Mobile Data",
    description: "No Wi-Fi in the nursery, travelling, or staying with family? Here is how to run a phone baby monitor over mobile data, and how much data it uses.",
    sections: [
      ["Can a baby monitor work without Wi-Fi?", [
        "Yes. A phone-based monitor like BabyCam.io only needs an internet connection, and mobile data (4G/5G) works just as well as Wi-Fi.",
        "That makes it handy when travelling, at grandparents’ homes, in hotels, or in rooms where the Wi-Fi signal does not reach.",
      ]],
      ["How to set it up on mobile data", [
        "Put a SIM with a data plan in the camera phone, or share data from another phone with a hotspot.",
        "Open babycam.io on the camera phone, sign in and start the camera room. Watch from your own phone as usual.",
        "BabyCam.io adjusts the video quality to the connection, and falls back to sound only if the signal becomes very weak, so you keep hearing your baby.",
      ]],
      ["Keeping data use under control", [
        "Live video uses far more data than sound, so a whole night of video can use a lot of a small data plan.",
        "Use Wi-Fi for the camera whenever it is available, and mobile data only as the backup.",
        "Check your carrier’s data counter after the first night so you know what a typical night costs on your plan.",
      ]],
      ["Safety reminders", [
        "Keep the camera phone and its cable out of the baby’s reach.",
        "A monitor is an aid — it does not replace checking on your baby or safe-sleep guidance.",
      ]],
    ],
    faq: [
      ["Does BabyCam.io work on 4G and 5G?", "Yes. The camera and the viewer can each use Wi-Fi or mobile data."],
      ["What happens if the signal drops?", "The video quality is reduced automatically, and if needed BabyCam.io switches to sound only so you can still hear your baby."],
      ["Can I use a hotspot?", "Yes. A phone hotspot works like any other internet connection for the camera phone."],
    ],
  },
  {
    slug: "share-baby-monitor-with-grandparents",
    title: "How to Let Grandparents Watch the Baby Live (Safely)",
    description: "Share your baby camera with grandparents and family by QR code, WhatsApp, Messenger, Viber or email — and take access away again with one tap.",
    sections: [
      ["The easiest ways to share", [
        "QR code: when family are with you, open Share on the camera and let them scan the QR code with their phone camera. The live view opens in their browser.",
        "Chat apps: tap WhatsApp, Messenger, Viber, Telegram, LINE or SMS in the share screen to send a private link. BabyCam.io shows the apps most used in your language first.",
        "Email invitation: send a named invitation from the share screen to a specific person.",
      ]],
      ["Do grandparents need an account?", [
        "No. People you share a private link or QR code with can watch in their phone’s browser without installing anything or signing up.",
      ]],
      ["Staying in control", [
        "Every shared link is private and can be revoked. In the share screen you see who has access, and removing a link also disconnects anyone watching through it.",
        "You can create a new link at any time if an old one was forwarded further than you wanted.",
        "Video is encrypted in transit and only reaches people with your link or shared access.",
      ]],
      ["Tips for families far away", [
        "Send the link in the family chat once; everyone can save it and open it whenever the baby is awake.",
        "For time zones, a quick message when the baby is awake helps relatives catch the live moments.",
      ]],
    ],
    faq: [
      ["Can grandparents watch from another country?", "Yes. The live view works over the internet from anywhere, on Wi-Fi or mobile data."],
      ["How do I stop someone from watching?", "Open Share on the camera and revoke their link. They are disconnected right away and the link stops working."],
      ["Which apps can I share through?", "QR code, WhatsApp, Messenger, Viber, Telegram, LINE, SMS, Facebook, X, VK and email, plus your phone’s own share menu."],
    ],
  },
];

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const ld = (obj) => `<script type="application/ld+json">${JSON.stringify(obj).replace(/</g, "\\u003c")}</script>`;

const STYLE = `*{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",Roboto,"Noto Sans",sans-serif;background:#0a1628;color:#eef3ff;line-height:1.6}
a{color:#8fc1ff}.wrap{max-width:760px;margin:0 auto;padding:20px}header{display:flex;align-items:center;justify-content:space-between;gap:12px}
.brand{display:flex;align-items:center;gap:10px;font-weight:700;font-size:20px;color:#fff;text-decoration:none}.brand img{width:36px;height:36px;border-radius:9px}
h1{font-size:clamp(26px,5vw,40px);line-height:1.2;margin:28px 0 10px}h2{font-size:22px;margin:28px 0 8px}.lead{font-size:18px;color:#c7d6f2}
ul{padding-inline-start:20px}li{margin:6px 0;color:#d6e1f5}.cta{background:#11223d;border:1px solid #1e3a63;border-radius:14px;padding:18px;margin:28px 0;text-align:center}
.btn{display:inline-block;padding:13px 24px;border-radius:12px;font-weight:700;text-decoration:none;background:#3b82f6;color:#fff;margin:6px}
.btn.ghost{background:transparent;border:1px solid #3b5b8c;color:#eef3ff}.muted{color:#8aa0c4;font-size:14px}.card{display:block;background:#11223d;border:1px solid #1e3a63;border-radius:14px;padding:16px;margin:12px 0;text-decoration:none;color:#eef3ff}
.card p{margin:4px 0 0;color:#b8c7e3}details{background:#11223d;border:1px solid #1e3a63;border-radius:12px;padding:12px 14px;margin:8px 0}summary{cursor:pointer;font-weight:600}
footer{border-top:1px solid #1e3a63;margin-top:32px;padding-top:16px;font-size:13px;color:#8aa0c4}`;

const head = (title, description, url, extra) => `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${esc(title)}</title>
    <meta name="description" content="${esc(description)}">
    <link rel="canonical" href="${url}">
    <meta name="theme-color" content="#0a1628">
    <link rel="icon" href="/favicon.ico">
    <link rel="apple-touch-icon" href="/apple-touch-icon.png">
    <meta property="og:type" content="article">
    <meta property="og:url" content="${url}">
    <meta property="og:title" content="${esc(title)}">
    <meta property="og:description" content="${esc(description)}">
    <meta property="og:image" content="${SITE}/og-image.jpg">
    <meta property="og:site_name" content="BabyCam.io">
    <meta name="twitter:card" content="summary_large_image">
    <meta name="twitter:title" content="${esc(title)}">
    <meta name="twitter:description" content="${esc(description)}">
    <meta name="twitter:image" content="${SITE}/og-image.jpg">
    ${extra}
    <style>${STYLE}</style>
  </head>`;

const top = `<header><a class="brand" href="/"><img src="/app-icon-192.png" alt="" width="36" height="36">BabyCam.io</a><nav><a href="/guides">Guides</a> · <a href="/pricing">Pricing</a> · <a href="/login">Sign in</a></nav></header>`;
const cta = `<div class="cta"><strong>Try BabyCam.io free for 60 days</strong><p class="muted">Live HD video, cry and motion alerts, two-way audio and private sharing. No credit card needed to start.</p><a class="btn" href="/signup">Start 60-Day Free Trial</a><a class="btn ghost" href="/install">Install from your browser</a></div>`;
const foot = `<footer>© ${new Date().getUTCFullYear()} BabyCam.io™ · <a href="/terms">Terms</a> · <a href="/privacy">Privacy</a> · <a href="/disclaimer">Disclaimer</a> · <a href="mailto:ceo@babycam.io">ceo@babycam.io</a><br>BabyCam.io is a monitoring aid and does not replace adult supervision.</footer>`;

export function guidePage(g) {
  const url = `${SITE}/guides/${g.slug}`;
  const graph = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "Article", headline: g.title, description: g.description, url, mainEntityOfPage: url, inLanguage: "en",
        datePublished: GUIDES_UPDATED, dateModified: GUIDES_UPDATED, image: `${SITE}/og-image.jpg`,
        author: { "@type": "Organization", name: "BabyCam.io", url: SITE },
        publisher: { "@type": "Organization", name: "BabyCam.io", logo: { "@type": "ImageObject", url: `${SITE}/app-icon-512.png` } } },
      { "@type": "FAQPage", mainEntity: g.faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) },
      { "@type": "BreadcrumbList", itemListElement: [
        { "@type": "ListItem", position: 1, name: "BabyCam.io", item: `${SITE}/` },
        { "@type": "ListItem", position: 2, name: "Guides", item: `${SITE}/guides` },
        { "@type": "ListItem", position: 3, name: g.title, item: url },
      ] },
    ],
  };
  const others = GUIDES.filter((o) => o.slug !== g.slug)
    .map((o) => `<a class="card" href="/guides/${o.slug}"><strong>${esc(o.title)}</strong><p>${esc(o.description)}</p></a>`).join("");
  return `${head(`${g.title} | BabyCam.io`, g.description, url, ld(graph))}
  <body><div class="wrap">${top}
    <p class="muted"><a href="/guides">Guides</a> › ${esc(g.title)}</p>
    <article>
      <h1>${esc(g.title)}</h1>
      <p class="lead">${esc(g.description)}</p>
      ${g.sections.map(([h, items]) => `<h2>${esc(h)}</h2><ul>${items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>`).join("\n      ")}
      ${cta}
      <h2>Questions parents ask</h2>
      ${g.faq.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join("\n      ")}
    </article>
    <h2>More guides</h2>${others}
    <p class="muted">Updated ${GUIDES_UPDATED}</p>
    ${foot}
  </div></body>
</html>
`;
}

export function guidesIndex() {
  const url = `${SITE}/guides`;
  const title = "Baby Monitor Guides — Phones, Mobile Data & Family Sharing | BabyCam.io";
  const description = "Practical guides for parents: turn an old phone into a baby monitor, monitor over mobile data, and let grandparents watch the baby live.";
  const graph = { "@context": "https://schema.org", "@type": "CollectionPage", name: title, description, url,
    hasPart: GUIDES.map((g) => ({ "@type": "Article", headline: g.title, url: `${SITE}/guides/${g.slug}` })) };
  return `${head(title, description, url, ld(graph))}
  <body><div class="wrap">${top}
    <h1>Baby monitor guides</h1>
    <p class="lead">${esc(description)}</p>
    ${GUIDES.map((g) => `<a class="card" href="/guides/${g.slug}"><strong>${esc(g.title)}</strong><p>${esc(g.description)}</p></a>`).join("\n    ")}
    ${cta}
    ${foot}
  </div></body>
</html>
`;
}

/** Google AdSense for the website (the Android app uses AdMob instead). */
export const ADSENSE_CLIENT_RE = /^ca-pub-\d{10,20}$/;

let loadedFor: string | null = null;

/** Adds Google's AdSense script once for this publisher ID. */
export function loadAdSense(client: string): boolean {
  if (typeof document === "undefined" || !ADSENSE_CLIENT_RE.test(client)) return false;
  if (loadedFor === client) return true;
  const script = document.createElement("script");
  script.async = true;
  script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(client)}`;
  script.crossOrigin = "anonymous";
  document.head.appendChild(script);
  loadedFor = client;
  return true;
}

/** Asks AdSense to fill the <ins class="adsbygoogle"> elements added since the last call. */
export function fillAdSlot() {
  try {
    const w = window as unknown as { adsbygoogle?: unknown[] };
    (w.adsbygoogle = w.adsbygoogle || []).push({});
  } catch {
    /* ad blocked or not ready */
  }
}

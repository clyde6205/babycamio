import { registerSW } from "virtual:pwa-register";

/**
 * Keeps every installed copy of BabyCam on the newest version with no re-download.
 *
 * The service worker checks for a new version on start, every 30 minutes and whenever
 * the app comes back to the screen. A new version is applied by a quick reload at a
 * safe moment: never while this phone is streaming as a camera or watching a camera.
 */
const BUSY = /^\/(camera|viewer)\//;
let pending: ((reload?: boolean) => Promise<void>) | null = null;

const applyIfSafe = () => {
  if (!pending || BUSY.test(window.location.pathname)) return;
  const apply = pending;
  pending = null;
  void apply(true);
};

export function initAppUpdates() {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;

  const updateSW = registerSW({
    immediate: true,
    onNeedRefresh() {
      pending = updateSW;
      applyIfSafe();
    },
    onRegisteredSW(_url, registration) {
      if (!registration) return;
      const check = () => { void registration.update().catch(() => undefined); };
      window.setInterval(check, 30 * 60 * 1000);
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible") check();
      });
      window.addEventListener("online", check);
    },
  });

  // Apply a waiting update as soon as the person leaves a camera/viewer screen.
  window.setInterval(applyIfSafe, 5000);
  window.addEventListener("popstate", applyIfSafe);

  // A screen that was built by an older version may ask for a file the new version
  // replaced; reload once to pick up the new files instead of showing an error.
  window.addEventListener("vite:preloadError", (event) => {
    try {
      if (sessionStorage.getItem("babycam_chunk_reload")) return;
      sessionStorage.setItem("babycam_chunk_reload", "1");
    } catch { /* private mode */ }
    event.preventDefault();
    window.location.reload();
  });
  window.setTimeout(() => { try { sessionStorage.removeItem("babycam_chunk_reload"); } catch { /* ignore */ } }, 30_000);
}

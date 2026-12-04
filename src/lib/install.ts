import { useSyncExternalStore } from "react";
import { Capacitor } from "@capacitor/core";

/**
 * App install ("download") engine.
 *
 * Chrome fires `beforeinstallprompt` once, very early, usually before the page that
 * wants to show an Install button has mounted. Capturing it here at startup (called
 * from main.tsx) means every Install button in the app can use it.
 */

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export const APP_URL = "https://babycam.io";
export const INSTALL_URL = `${APP_URL}/install`;

let deferred: BeforeInstallPromptEvent | null = null;
let justInstalled = false;
let version = 0;
const listeners = new Set<() => void>();
const emit = () => {
  version += 1;
  listeners.forEach((listener) => listener());
};

let initialised = false;
export function initInstallCapture() {
  if (initialised || typeof window === "undefined") return;
  initialised = true;
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    deferred = event as BeforeInstallPromptEvent;
    emit();
  });
  window.addEventListener("appinstalled", () => {
    justInstalled = true;
    deferred = null;
    try { localStorage.setItem("babycam_installed", "1"); } catch { /* private mode */ }
    emit();
  });
  window.matchMedia?.("(display-mode: standalone)").addEventListener?.("change", emit);
}

export type Platform = "android" | "ios" | "desktop";
export type InAppBrowser = "facebook" | "messenger" | "instagram" | "line" | "tiktok" | "wechat" | "other" | null;

export interface InstallEnv {
  platform: Platform;
  /** Running as the installed app (home-screen icon or Android app). */
  standalone: boolean;
  /** Opened inside another app's built-in browser, where installing is impossible. */
  inApp: InAppBrowser;
  /** iPhone/iPad browser other than Safari (Chrome, Firefox, Edge on iOS). */
  iosNonSafari: boolean;
  samsung: boolean;
}

export function detectEnv(ua: string = typeof navigator !== "undefined" ? navigator.userAgent : ""): InstallEnv {
  const ios = /iPhone|iPad|iPod/i.test(ua) || (typeof navigator !== "undefined" && navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const android = /Android/i.test(ua);
  const inApp: InAppBrowser =
    /FB_IAB|FBAN|FBAV|FBIOS|FB4A/i.test(ua) ? (/Messenger|Orca/i.test(ua) ? "messenger" : "facebook") :
    /Messenger/i.test(ua) ? "messenger" :
    /Instagram/i.test(ua) ? "instagram" :
    /\bLine\//i.test(ua) ? "line" :
    /musical_ly|TikTok|BytedanceWebview/i.test(ua) ? "tiktok" :
    /MicroMessenger/i.test(ua) ? "wechat" :
    android && /; wv\)/.test(ua) ? "other" :
    null;
  let standalone = false;
  if (typeof window !== "undefined") {
    standalone =
      Capacitor.isNativePlatform() ||
      window.matchMedia?.("(display-mode: standalone)").matches ||
      window.matchMedia?.("(display-mode: fullscreen)").matches ||
      (navigator as unknown as { standalone?: boolean }).standalone === true ||
      document.referrer.startsWith("android-app://");
  }
  return {
    platform: ios ? "ios" : android ? "android" : "desktop",
    standalone,
    inApp,
    iosNonSafari: ios && /CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua),
    samsung: /SamsungBrowser/i.test(ua),
  };
}

/** Shows the browser's own install dialog. */
export async function promptInstall(): Promise<"accepted" | "dismissed" | "unavailable"> {
  const event = deferred;
  if (!event) return "unavailable";
  deferred = null;
  emit();
  try {
    await event.prompt();
    const { outcome } = await event.userChoice;
    if (outcome === "accepted") justInstalled = true;
    emit();
    return outcome;
  } catch {
    return "unavailable";
  }
}

/** Android: reopen the current page in real Chrome from inside Facebook/Messenger etc. */
export function chromeIntentUrl(url: string) {
  const parsed = new URL(url);
  return `intent://${parsed.host}${parsed.pathname}${parsed.search}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(url)};end`;
}

export function openInChrome(url = window.location.href) {
  window.location.href = chromeIntentUrl(url);
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export interface InstallState {
  env: InstallEnv;
  /** The browser has a one-tap install dialog ready. */
  canPrompt: boolean;
  /** Already installed or just installed. */
  installed: boolean;
  install: typeof promptInstall;
}

export function useInstall(): InstallState {
  useSyncExternalStore(subscribe, () => version, () => version);
  const env = detectEnv();
  let remembered = false;
  try { remembered = localStorage.getItem("babycam_installed") === "1"; } catch { /* private mode */ }
  return {
    env,
    canPrompt: Boolean(deferred),
    installed: env.standalone || justInstalled || (remembered && !deferred),
    install: promptInstall,
  };
}

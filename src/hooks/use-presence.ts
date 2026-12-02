import { useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";
import i18n from "@/i18n";

const platform = () => {
  const ua = navigator.userAgent;
  const standalone = window.matchMedia?.("(display-mode: standalone)").matches;
  const os = /Android/i.test(ua) ? "android" : /iPhone|iPad|iPod/i.test(ua) ? "ios" : /Windows/i.test(ua) ? "windows" : /Mac/i.test(ua) ? "mac" : /Linux/i.test(ua) ? "linux" : "other";
  return `${os}${standalone ? "-app" : "-web"}`;
};

/** Reports "online now", language, timezone and platform for the founder console. */
export function usePresence() {
  useEffect(() => {
    let stopped = false;
    const ping = async () => {
      if (stopped || document.visibilityState !== "visible") return;
      const { data } = await supabase.auth.getSession();
      if (!data.session) return;
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "unknown";
      await supabase.rpc("touch_presence" as never, {
        _language: i18n.resolvedLanguage || i18n.language || navigator.language,
        _timezone: tz,
        _platform: platform(),
      } as never);
    };
    void ping();
    const id = window.setInterval(ping, 120_000);
    const onVisible = () => void ping();
    document.addEventListener("visibilitychange", onVisible);
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_IN") void ping();
    });
    return () => {
      stopped = true;
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
      sub.subscription.unsubscribe();
    };
  }, []);
}

import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { X } from "lucide-react";
import { useInstall } from "@/lib/install";

const DISMISS_KEY = "babycam_install_banner_dismissed";
const DISMISS_DAYS = 7;

const recentlyDismissed = () => {
  try {
    const at = Number(localStorage.getItem(DISMISS_KEY) || 0);
    return Date.now() - at < DISMISS_DAYS * 86_400_000;
  } catch {
    return false;
  }
};

/**
 * Small, dismissible bar inviting phone users to install the app. One tap installs
 * where the browser allows it; otherwise it opens the guided install page.
 */
const InstallBanner = ({ className = "" }: { className?: string }) => {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { env, canPrompt, installed, install } = useInstall();
  const [hidden, setHidden] = useState(recentlyDismissed);

  if (installed || hidden) return null;
  // Desktop only sees it when Chrome/Edge actually offers install.
  if (env.platform === "desktop" && !canPrompt) return null;

  const dismiss = () => {
    try { localStorage.setItem(DISMISS_KEY, String(Date.now())); } catch { /* private mode */ }
    setHidden(true);
  };

  const go = async () => {
    if (canPrompt) {
      const outcome = await install();
      if (outcome !== "unavailable") return;
    }
    navigate("/install");
  };

  return (
    <div
      role="region"
      aria-label={t("install.bannerText")}
      data-testid="install-banner"
      className={`fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-40 mx-auto flex max-w-md items-center gap-3 rounded-2xl border border-white/10 bg-slate-900/95 p-3 text-white shadow-2xl backdrop-blur animate-in slide-in-from-bottom-4 fade-in duration-300 ${className}`}
    >
      <img src="/icon-192.png" alt="" width={40} height={40} className="h-10 w-10 shrink-0 rounded-xl" />
      <p className="min-w-0 flex-1 text-sm leading-5">{t("install.bannerText")}</p>
      <button onClick={() => void go()} className="h-10 shrink-0 rounded-full bg-[hsl(var(--brand-blue))] px-4 text-sm font-semibold text-white hover:bg-[hsl(var(--brand-blue-light))]">
        {t("install.bannerAction")}
      </button>
      <button onClick={dismiss} className="flex h-10 w-8 shrink-0 items-center justify-center text-white/60" aria-label={t("install.notNow")}>
        <X className="h-4 w-4" />
      </button>
    </div>
  );
};

export default InstallBanner;

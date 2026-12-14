import { useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Shield, Video } from "lucide-react";
import { cn } from "@/lib/utils";

type Props = {
  isAdmin: boolean;
  /** "light" for dark/brand backgrounds (home page), "default" for app screens */
  variant?: "default" | "light";
  className?: string;
};

/**
 * Two-tab switch between the normal app (your cameras) and the founder's Admin console.
 * Shown only to signed-in admins; the active side is highlighted.
 */
const ModeSwitch = ({ isAdmin, variant = "default", className }: Props) => {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const { t } = useTranslation();
  if (!isAdmin) return null;

  const onAdmin = pathname.startsWith("/admin");
  const onApp = pathname.startsWith("/dashboard");
  const light = variant === "light";

  const tab = (active: boolean) =>
    cn(
      "touch-target flex min-h-[40px] items-center whitespace-nowrap gap-1.5 rounded-full px-3 text-sm font-semibold transition-colors",
      active
        ? light
          ? "bg-white text-slate-900 shadow"
          : "bg-primary text-primary-foreground shadow"
        : light
          ? "text-white/85 hover:bg-white/15"
          : "text-muted-foreground hover:bg-muted hover:text-foreground",
    );

  return (
    <div
      role="tablist"
      aria-label={t("mode.switchLabel")}
      data-testid="mode-switch"
      className={cn(
        "inline-flex items-center gap-1 rounded-full p-1",
        light ? "bg-white/10 ring-1 ring-white/25" : "bg-muted/70 ring-1 ring-border",
        className,
      )}
    >
      <button
        type="button"
        role="tab"
        aria-selected={onApp}
        data-testid="mode-app"
        className={tab(onApp)}
        onClick={() => !onApp && navigate("/dashboard")}
      >
        <Video className="h-4 w-4" /> {t("mode.app")}
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={onAdmin}
        data-testid="mode-admin"
        className={cn(
          tab(onAdmin),
          onAdmin && "bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950",
        )}
        onClick={() => !onAdmin && navigate("/admin")}
      >
        <Shield className="h-4 w-4" /> {t("mode.admin")}
      </button>
    </div>
  );
};

export default ModeSwitch;

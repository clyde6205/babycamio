import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Crown } from "lucide-react";
import { T } from "@/lib/tx";
import { useAccess } from "@/hooks/use-access";

/** Countdown for free-trial users: how many days are left and when Pro becomes necessary. */
const TrialBanner = () => {
  const { access } = useAccess();
  const navigate = useNavigate();
  const { i18n } = useTranslation();
  if (!access || access.pro || access.admin || access.locked) return null;
  const soon = access.daysLeft <= 7;
  const date = access.trialEndsAt?.toLocaleDateString(i18n.language, { year: "numeric", month: "long", day: "numeric" }) ?? "";
  return (
    <button
      type="button"
      onClick={() => navigate("/pricing")}
      data-testid="trial-banner"
      className={`mb-4 flex w-full items-center gap-3 rounded-xl px-4 py-3 text-left text-sm ${soon ? "bg-amber-500/15 text-amber-700 dark:text-amber-300" : "bg-primary/10 text-foreground"}`}
    >
      <Crown className="h-5 w-5 shrink-0 text-amber-500" />
      <span className="min-w-0 flex-1">
        <strong>{T("Free trial: {{count}} days left", { count: access.daysLeft })}</strong>
        <span className="block text-xs opacity-80">{T("Upgrade to Pro before {{date}} to keep using BabyCam.io.", { date })}</span>
      </span>
      <span className="shrink-0 font-semibold underline">{T("Upgrade")}</span>
    </button>
  );
};

export default TrialBanner;

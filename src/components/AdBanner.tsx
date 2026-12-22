import { useEffect } from "react";
import { T } from "@/lib/tx";
import { useAdMob } from "@/hooks/use-admob";
import WebAdSlot from "@/components/WebAdSlot";

interface AdBannerProps { className?: string }

/** Ads for free-trial users: AdMob in the Android app, Google AdSense on the website. Never for Pro. */
const AdBanner = ({ className }: AdBannerProps) => {
  const { showBanner, hideBanner, loading, adsOn, ads } = useAdMob();
  const active = !loading && adsOn && ads.banner_enabled;

  useEffect(() => {
    if (active) showBanner();
    return () => { hideBanner(); };
  }, [active, showBanner, hideBanner]);

  if (!active) return null;
  return (
    <div className={`bg-muted/50 border-t px-4 py-3 text-center ${className || ""}`}>
      <WebAdSlot client={ads.adsense_client} slot={ads.adsense_slot} className="mb-2" />
      <p className="text-xs text-muted-foreground">
        Ad-supported · <a href="/pricing" className="text-primary font-medium">{T("Upgrade to remove ads")}</a>
      </p>
    </div>
  );
};

export default AdBanner;

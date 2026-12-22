import { useEffect, useRef } from "react";
import { Capacitor } from "@capacitor/core";
import { fillAdSlot, loadAdSense, ADSENSE_CLIENT_RE } from "@/lib/adsense";

interface Props { client: string; slot?: string; className?: string }

/** One responsive Google AdSense ad on the website. Renders nothing in the Android app or without a publisher ID. */
const WebAdSlot = ({ client, slot, className }: Props) => {
  const filled = useRef(false);
  const ok = !Capacitor.isNativePlatform() && ADSENSE_CLIENT_RE.test(client);

  useEffect(() => {
    if (!ok || filled.current) return;
    if (loadAdSense(client)) {
      filled.current = true;
      fillAdSlot();
    }
  }, [ok, client]);

  if (!ok) return null;
  return (
    <ins
      className={`adsbygoogle block ${className || ""}`}
      style={{ display: "block", minHeight: 90 }}
      data-ad-client={client}
      {...(slot ? { "data-ad-slot": slot } : {})}
      data-ad-format="auto"
      data-full-width-responsive="true"
      data-testid="adsense-slot"
    />
  );
};

export default WebAdSlot;

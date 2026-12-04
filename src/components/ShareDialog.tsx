import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { QrCode } from "lucide-react";
import ShareHub from "@/components/ShareHub";

interface ShareDialogProps {
  roomId: string;
  roomName: string;
  userId: string;
  /** "icon" for tight rows, "button" for a labelled Share button. */
  variant?: "icon" | "button";
  className?: string;
}

/** One tap opens the share screen: QR, link, apps and who-can-watch controls. */
const ShareDialog = ({ roomId, roomName, userId, variant = "button", className }: ShareDialogProps) => {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const friendlyName = roomName.replace(/-[a-z0-9]+$/i, "").replace(/-/g, " ") || roomName;

  return (
    <>
      {variant === "icon" ? (
        <Button variant="ghost" size="icon" className={`h-11 w-11 ${className ?? ""}`} aria-label={t("shareFlow.share")} onClick={() => setOpen(true)}>
          <QrCode className="h-5 w-5" />
        </Button>
      ) : (
        <Button size="sm" variant="outline" className={`touch-target ${className ?? ""}`} onClick={() => setOpen(true)} data-testid="open-share">
          <QrCode className="mr-1 h-4 w-4" /> {t("shareFlow.share")}
        </Button>
      )}
      {open && (
        <ShareHub open={open} onOpenChange={setOpen} title={friendlyName} owner={{ roomId, userId, roomName }} />
      )}
    </>
  );
};

export default ShareDialog;

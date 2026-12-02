import { useState } from "react";
import { useTranslation } from "react-i18next";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Check, Copy, Loader2, QrCode, Share2, Trash2, UserPlus } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import ShareSheet from "@/components/ShareSheet";
import { copyText, getOrCreateRoomLink, grantLabel, mailUrl, openExternal, revokeAccess, viewerLink } from "@/lib/share";

interface SharedUser {
  id: string;
  shared_with_email: string;
  access_code: string;
  is_active: boolean;
  created_at: string;
}

interface ShareDialogProps {
  roomId: string;
  roomName: string;
  userId: string;
}

const ShareDialog = ({ roomId, roomName, userId }: ShareDialogProps) => {
  const { t } = useTranslation();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [sharing, setSharing] = useState(false);
  const [sharedUsers, setSharedUsers] = useState<SharedUser[]>([]);
  const [loading, setLoading] = useState(false);
  const [copiedLink, setCopiedLink] = useState<string | null>(null);
  const [linkUrl, setLinkUrl] = useState<string | null>(null);
  const [openingLink, setOpeningLink] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const friendlyName = roomName.replace(/-[a-z0-9]+$/i, "").replace(/-/g, " ") || roomName;

  const loadSharedUsers = async () => {
    setLoading(true);
    const { data, error } = await supabase
      .from("shared_access")
      .select("id, shared_with_email, access_code, is_active, created_at")
      .eq("room_id", roomId)
      .eq("granted_by", userId)
      .order("created_at", { ascending: false });
    if (error) {
      toast({ title: t("common.error"), description: error.message, variant: "destructive" });
    } else {
      setSharedUsers((data || []) as SharedUser[]);
    }
    setLoading(false);
  };

  const handleOpen = (isOpen: boolean) => {
    setOpen(isOpen);
    if (isOpen) void loadSharedUsers();
  };

  const shareRoom = async () => {
    const to = email.trim().toLowerCase();
    if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
      toast({ title: "Valid email required", description: "Enter the viewer's email address.", variant: "destructive" });
      return;
    }
    setSharing(true);
    try {
      const shareToken = crypto.randomUUID();
      const privateLink = viewerLink(shareToken);
      const { error } = await supabase.from("shared_access").insert({
        room_id: roomId,
        granted_by: userId,
        shared_with_email: to,
        access_code: shareToken,
      });
      if (error) throw error;

      openExternal(mailUrl(
        to,
        `Watch "${friendlyName}" live on BabyCam.io`,
        `Hi!\n\nYou've been invited to watch my baby camera "${friendlyName}" live.\n\nOpen this private link (no download or account needed):\n${privateLink}\n\nKeep this link private.\n\nSent with BabyCam.io`,
      ));
      setEmail("");
      await loadSharedUsers();
      toast({ title: t("share.accessShared"), description: `A revocable private viewer link was prepared for ${to}.` });
    } catch (err: unknown) {
      toast({ title: t("common.error"), description: err instanceof Error ? err.message : "Unexpected sharing error", variant: "destructive" });
    } finally {
      setSharing(false);
    }
  };

  const revokeViewer = async (viewer: SharedUser) => {
    try {
      const { disconnected } = await revokeAccess("share", viewer.id);
      setSharedUsers((prev) => prev.map((row) => row.id === viewer.id ? { ...row, is_active: false } : row));
      if (linkUrl && linkUrl === viewerLink(viewer.access_code)) setLinkUrl(null);
      toast({
        title: t("share.accessRevoked"),
        description: disconnected > 0
          ? t("shareHub.revokedDisconnected", { count: disconnected })
          : t("shareHub.revokedOnly"),
      });
    } catch (err: unknown) {
      toast({ title: t("common.error"), description: err instanceof Error ? err.message : "Could not revoke access", variant: "destructive" });
    }
  };

  const copyViewerLink = async (viewer: SharedUser) => {
    if (await copyText(viewerLink(viewer.access_code))) {
      setCopiedLink(viewer.id);
      window.setTimeout(() => setCopiedLink(null), 2000);
    } else {
      toast({ title: t("common.error"), description: "Copy is unavailable on this device — use Share link instead.", variant: "destructive" });
    }
  };

  const openShareSheet = async () => {
    setOpeningLink(true);
    try {
      const token = await getOrCreateRoomLink(roomId, userId);
      setLinkUrl(viewerLink(token));
      setSheetOpen(true);
      void loadSharedUsers();
    } catch (err: unknown) {
      toast({ title: t("common.error"), description: err instanceof Error ? err.message : "Could not create a share link", variant: "destructive" });
    } finally {
      setOpeningLink(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon" className="h-11 w-11" aria-label="Share room">
          <Share2 className="h-4 w-4" />
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="capitalize">{t("share.shareRoom", { name: friendlyName })}</DialogTitle>
          <DialogDescription>{t("share.inviteDesc")}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <Button onClick={() => void openShareSheet()} disabled={openingLink} className="h-12 w-full text-base">
            {openingLink ? <Loader2 className="mr-2 h-5 w-5 animate-spin" /> : <QrCode className="mr-2 h-5 w-5" />}
            {t("shareHub.open")}
          </Button>

          <div className="space-y-2">
            <Label>{t("share.inviteViewer")}</Label>
            <div className="flex gap-2">
              <Input
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder={t("share.emailPlaceholder")}
                onKeyDown={(event) => event.key === "Enter" && void shareRoom()}
              />
              <Button onClick={shareRoom} disabled={sharing} size="sm" className="h-11 w-11">
                {sharing ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
              </Button>
            </div>
          </div>

          <div className="space-y-2">
            <Label className="text-xs uppercase tracking-wider text-muted-foreground">
              {t("share.sharedWith", { count: sharedUsers.filter((viewer) => viewer.is_active).length })}
            </Label>
            {loading ? (
              <div className="py-4 text-center">
                <Loader2 className="mx-auto h-5 w-5 animate-spin text-muted-foreground" />
              </div>
            ) : sharedUsers.length === 0 ? (
              <p className="py-4 text-center text-sm text-muted-foreground">{t("share.noViewers")}</p>
            ) : (
              <div className="max-h-56 space-y-2 overflow-y-auto">
                {sharedUsers.map((viewer) => (
                  <div key={viewer.id} className={`flex items-center justify-between gap-2 rounded-lg border p-2.5 text-sm ${!viewer.is_active ? "opacity-50" : ""}`}>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{grantLabel(viewer.shared_with_email)}</p>
                      <p className="text-xs text-muted-foreground">
                        {viewer.is_active ? "Private link active" : "Access revoked"}
                      </p>
                    </div>
                    {viewer.is_active ? (
                      <div className="flex shrink-0 items-center gap-1">
                        <Button type="button" variant="outline" size="sm" className="h-9" onClick={() => void copyViewerLink(viewer)}>
                          {copiedLink === viewer.id ? <Check className="mr-1 h-3 w-3" /> : <Copy className="mr-1 h-3 w-3" />}
                          {t("shareHub.copyLink")}
                        </Button>
                        <Button variant="ghost" size="icon" className="h-11 w-11 text-destructive" onClick={() => void revokeViewer(viewer)} aria-label="Revoke access">
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    ) : (
                      <span className="text-xs text-muted-foreground">{t("share.revoked")}</span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </DialogContent>
      {linkUrl && (
        <ShareSheet open={sheetOpen} onOpenChange={setSheetOpen} url={linkUrl} title={friendlyName} roomName={roomName} roomId={roomId} />
      )}
    </Dialog>
  );
};

export default ShareDialog;

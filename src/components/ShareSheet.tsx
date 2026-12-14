import { useRef, useState } from "react";
import { T } from "@/lib/tx";
import { useTranslation } from "react-i18next";
import { QRCodeCanvas } from "qrcode.react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { AtSign, Check, Copy, Download, Facebook, Mail, MessageCircle, MessageSquare, Phone, QrCode, Send, Share2, Users } from "lucide-react";
import EmailInvite from "@/components/EmailInvite";
import {
  brandedQrBlob, channelOrder, copyText, facebookUrl, lineUrl, mailUrl, messengerUrl, openExternal, saveFile,
  shareImage, shareLink, smsUrl, telegramUrl, viberUrl, vkUrl, whatsappUrl, xUrl, type ShareChannel,
} from "@/lib/share";

interface Props {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  url: string;
  /** Short name shown on the QR picture, e.g. camera name */
  title: string;
  /** Message sent with the link */
  message?: string;
  /** Camera room name — when set (owner side), shows the server-sent email invitation block */
  roomName?: string;
  /** Camera room id — lets the email invitation block skip the name lookup */
  roomId?: string;
}

/** One sharing hub used everywhere: QR first, then WhatsApp, Messenger, SMS, email, Telegram, copy. */
const ShareSheet = ({ open, onOpenChange, url, title, message, roomName, roomId }: Props) => {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const qrWrap = useRef<HTMLDivElement>(null);
  const [copied, setCopied] = useState(false);
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const text = message || t("shareHub.defaultMessage", { name: title });
  const full = `${text}\n${url}`;
  const fileName = `babycam-${title.replace(/[^a-z0-9]+/gi, "-").toLowerCase() || "camera"}-qr.png`;

  const getQr = async () => {
    const canvas = qrWrap.current?.querySelector("canvas");
    if (!canvas) throw new Error("QR not ready");
    return brandedQrBlob(canvas, title, url);
  };

  const sendQr = async () => {
    try {
      const shared = await shareImage(await getQr(), fileName, text, url);
      if (!shared) toast({ title: T("QR code saved"), description: T("Your phone saved the picture — attach it in WhatsApp or any chat.") });
    } catch (e: any) {
      toast({ title: T("Couldn't share the QR code"), description: e?.message, variant: "destructive" });
    }
  };

  const saveQr = async () => {
    try {
      const result = await saveFile(await getQr(), fileName);
      if (result.ok) toast({ title: T("QR code saved"), description: `Saved to ${result.where}.` });
    } catch (e: any) {
      toast({ title: T("Couldn't save the QR code"), description: e?.message, variant: "destructive" });
    }
  };

  const copy = async () => {
    if (await copyText(url)) { setCopied(true); setTimeout(() => setCopied(false), 2000); toast({ title: t("shareHub.linkCopied") }); }
  };

  const more = async () => { if (!(await shareLink("BabyCam.io", text, url))) copy(); };

  const channels: Record<ShareChannel, { label: string; icon: typeof MessageCircle; tone: string; go: () => void }> = {
    whatsapp: { label: T("WhatsApp"), icon: MessageCircle, tone: "bg-[#25D366]", go: () => openExternal(whatsappUrl(full, phone)) },
    messenger: { label: T("Messenger"), icon: MessageCircle, tone: "bg-[#0084FF]", go: () => openExternal(messengerUrl(url)) },
    viber: { label: T("Viber"), icon: Phone, tone: "bg-[#7360F2]", go: () => openExternal(viberUrl(full)) },
    telegram: { label: T("Telegram"), icon: Send, tone: "bg-[#229ED9]", go: () => openExternal(telegramUrl(url, text)) },
    line: { label: T("LINE"), icon: MessageSquare, tone: "bg-[#06C755]", go: () => openExternal(lineUrl(full)) },
    sms: { label: T("SMS"), icon: MessageSquare, tone: "bg-accent", go: () => openExternal(smsUrl(full, phone)) },
    facebook: { label: T("Facebook"), icon: Facebook, tone: "bg-[#1877F2]", go: () => openExternal(facebookUrl(url)) },
    x: { label: "X", icon: AtSign, tone: "bg-black", go: () => openExternal(xUrl(url, text)) },
    vk: { label: "VK", icon: Users, tone: "bg-[#0077FF]", go: () => openExternal(vkUrl(url, `BabyCam.io — ${title}`)) },
    email: { label: t("shareHub.email"), icon: Mail, tone: "bg-muted-foreground", go: () => openExternal(mailUrl(email.trim(), `BabyCam.io — ${title}`, `${text}\n\n${url}`)) },
  };
  const apps = channelOrder(i18n.resolvedLanguage || i18n.language || navigator.language).map((id) => ({ id, ...channels[id] }));


  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md max-h-[92dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 capitalize"><QrCode className="h-5 w-5 text-primary" /> {t("shareHub.title", { name: title })}</DialogTitle>
          <DialogDescription>{t("shareHub.subtitle")}</DialogDescription>
        </DialogHeader>

        {/* 1. QR code first */}
        <div className="flex flex-col items-center gap-3 rounded-xl border bg-card p-4">
          <div ref={qrWrap} className="rounded-lg bg-white p-2" aria-label={T("QR code")}>
            <QRCodeCanvas value={url} size={200} level="H" marginSize={1} />
          </div>
          <div className="grid w-full grid-cols-2 gap-2">
            <Button onClick={sendQr} className="h-11 bg-success text-success-foreground hover:bg-success/90">
              <MessageCircle className="mr-2 h-4 w-4" /> {t("shareHub.qrToWhatsapp")}
            </Button>
            <Button variant="outline" onClick={saveQr} className="h-11"><Download className="mr-2 h-4 w-4" /> {t("shareHub.saveQr")}</Button>
          </div>
          <p className="text-center text-xs text-muted-foreground">{t("shareHub.qrHint")}</p>
        </div>

        {/* 2. Apps */}
        <div className="space-y-2">
          <Input inputMode="tel" placeholder={t("shareHub.phonePlaceholder")} value={phone} onChange={(e) => setPhone(e.target.value)} />
          <div className="grid grid-cols-5 gap-2">
            {apps.map(({ id, label, icon: Icon, tone, go }) => (
              <button key={id} type="button" onClick={go} aria-label={label} className="flex flex-col items-center gap-1.5 rounded-xl p-2 hover:bg-muted active:bg-muted">
                <span className={`flex h-11 w-11 items-center justify-center rounded-full ${tone} text-white`}><Icon className="h-5 w-5" /></span>
                <span className="text-[11px] font-medium">{label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* 3. Server-sent email invitation (owner side) */}
        {(roomName || roomId) && <EmailInvite roomName={roomName || ""} roomId={roomId} />}

        {/* 4. Email via own mail app */}
        <div className="flex gap-2">
          <Input type="email" placeholder={t("shareHub.emailPlaceholder")} value={email} onChange={(e) => setEmail(e.target.value)} />
          <Button
            variant="secondary"
            onClick={() => openExternal(mailUrl(email.trim(), `Watch "${title}" live on BabyCam.io`, `Hi!\n\n${text}\n\n${url}\n\nOr scan the QR code in the BabyCam.io app.\n\nSent with BabyCam.io`))}
          >
            <Mail className="mr-1 h-4 w-4" /> {t("shareHub.email")}
          </Button>
        </div>

        {/* 4. Copy / more */}
        <div className="grid grid-cols-2 gap-2">
          <Button variant="outline" onClick={copy}>{copied ? <Check className="mr-2 h-4 w-4" /> : <Copy className="mr-2 h-4 w-4" />}{copied ? t("shareHub.copied") : t("shareHub.copyLink")}</Button>
          <Button variant="outline" onClick={more}><Share2 className="mr-2 h-4 w-4" /> {t("shareHub.moreApps")}</Button>
        </div>
        <p className="break-all text-center font-mono text-[11px] text-muted-foreground">{url}</p>
      </DialogContent>
    </Dialog>
  );
};

export default ShareSheet;

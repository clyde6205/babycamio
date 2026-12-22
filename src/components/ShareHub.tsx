import { useCallback, useEffect, useRef, useState } from "react";
import { T } from "@/lib/tx";
import { useTranslation } from "react-i18next";
import { QRCodeCanvas } from "qrcode.react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import {
  AtSign, Check, ChevronDown, Copy, Download, Expand, Facebook, Image as ImageIcon, Link2, Loader2, Mail,
  MessageCircle, MessageSquare, Phone, RefreshCw, Send, Share2, Trash2, Users,
} from "lucide-react";
import EmailInvite from "@/components/EmailInvite";
import {
  brandedQrBlob, channelOrder, copyText, facebookUrl, getOrCreateRoomLink, grantLabel, lineUrl, LINK_ACCESS_EMAIL,
  mailUrl, messengerUrl, openExternal, revokeAccess, saveFile, shareImage, shareLink, smsUrl, telegramUrl,
  viberUrl, viewerLink, vkUrl, whatsappUrl, xUrl, type ShareChannel,
} from "@/lib/share";
import { detectEnv } from "@/lib/install";

interface Grant {
  id: string;
  shared_with_email: string;
  access_code: string;
  is_active: boolean;
  created_at: string;
}

export interface ShareHubOwner {
  roomId: string;
  userId: string;
  roomName: string;
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Name printed on the QR picture and in the message, e.g. the camera name. */
  title: string;
  /** A ready link (app install link). */
  url?: string;
  /** Camera owner: the private viewer link is created (or reused) when the sheet opens. */
  owner?: ShareHubOwner;
  /** Message sent with the link. */
  message?: string;
  /** Heading override, e.g. "Share BabyCam.io". */
  heading?: string;
  subheading?: string;
}

/**
 * The single sharing screen used everywhere (camera, dashboard, install page).
 * Order of use: QR code (fastest for the phone next to you) → Send link (phone's own
 * share menu) → the chat apps people actually use in the viewer's region → copy.
 */
const ShareHub = ({ open, onOpenChange, title, url: fixedUrl, owner, message, heading, subheading }: Props) => {
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const qrWrap = useRef<HTMLButtonElement>(null);
  const [url, setUrl] = useState<string | null>(fixedUrl ?? null);
  const [preparing, setPreparing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [big, setBig] = useState(false);
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [grants, setGrants] = useState<Grant[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);

  const text = message || t("shareHub.defaultMessage", { name: title });
  const full = url ? `${text}\n${url}` : text;
  const fileName = `babycam-${title.replace(/[^a-z0-9]+/gi, "-").toLowerCase() || "camera"}-qr.png`;
  const env = detectEnv();

  const loadGrants = useCallback(async () => {
    if (!owner) return;
    const { supabase } = await import("@/integrations/supabase/client");
    const { data } = await supabase
      .from("shared_access")
      .select("id, shared_with_email, access_code, is_active, created_at")
      .eq("room_id", owner.roomId)
      .eq("granted_by", owner.userId)
      .order("created_at", { ascending: false });
    setGrants((data || []) as Grant[]);
  }, [owner?.roomId, owner?.userId]);

  const prepare = useCallback(async () => {
    if (!owner) return;
    setPreparing(true);
    setError(null);
    try {
      const token = await getOrCreateRoomLink(owner.roomId, owner.userId);
      setUrl(viewerLink(token));
      void loadGrants();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create a share link");
    } finally {
      setPreparing(false);
    }
  }, [owner?.roomId, owner?.userId, loadGrants]);

  useEffect(() => {
    if (fixedUrl) setUrl(fixedUrl);
  }, [fixedUrl]);

  const ownerKey = owner ? `${owner.roomId}:${owner.userId}` : "";
  useEffect(() => {
    if (!open) {
      setBig(false);
      return;
    }
    if (!ownerKey) return;
    if (!url && !preparing) void prepare();
    else void loadGrants();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, ownerKey]);

  // Phone Back button closes this screen instead of leaving the page.
  const onOpenChangeRef = useRef(onOpenChange);
  onOpenChangeRef.current = onOpenChange;
  useEffect(() => {
    if (!open) return;
    let closedByBack = false;
    window.history.pushState({ ...(window.history.state || {}), babycamSheet: true }, "");
    const onPop = () => {
      closedByBack = true;
      onOpenChangeRef.current(false);
    };
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
      if (!closedByBack && window.history.state?.babycamSheet) window.history.back();
    };
  }, [open]);

  const getQr = async () => {
    const canvas = qrWrap.current?.querySelector("canvas");
    if (!canvas || !url) throw new Error("QR not ready");
    return brandedQrBlob(canvas, title, url);
  };

  const sendQr = async () => {
    try {
      const shared = await shareImage(await getQr(), fileName, text, url!);
      if (!shared) toast({ title: t("shareFlow.qrSaved"), description: t("shareFlow.qrSavedHint") });
    } catch (e) {
      toast({ title: t("common.error"), description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    }
  };

  const saveQr = async () => {
    try {
      const result = await saveFile(await getQr(), fileName);
      if (result.ok) toast({ title: t("shareFlow.qrSaved"), description: result.where });
    } catch (e) {
      toast({ title: t("common.error"), description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    }
  };

  const copy = async () => {
    if (!url) return;
    if (await copyText(url)) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
      toast({ title: t("shareHub.linkCopied") });
    }
  };

  const sendLink = async () => {
    if (!url) return;
    if (!(await shareLink("BabyCam.io", text, url))) await copy();
  };

  const messenger = async () => {
    if (!url) return;
    // Messenger's share link only works on iPhone; Android's own share menu lists Messenger.
    if (env.platform === "android" && typeof navigator.share === "function") {
      toast({ title: t("shareFlow.pickMessenger") });
      await shareLink("BabyCam.io", text, url);
      return;
    }
    openExternal(env.platform === "ios" ? messengerUrl(url) : facebookUrl(url));
  };

  const viber = async () => {
    if (!url) return;
    // viber:// only opens on phones; on a computer nothing would happen, so copy the link instead.
    if (env.platform === "desktop") {
      if (await copyText(full)) toast({ title: t("shareHub.linkCopied"), description: T("Paste it into a Viber chat.") });
      return;
    }
    openExternal(viberUrl(full));
  };

  const channels: Record<ShareChannel, { label: string; icon: typeof MessageCircle; tone: string; go: () => void }> = {
    whatsapp: { label: T("WhatsApp"), icon: MessageCircle, tone: "bg-[#25D366]", go: () => openExternal(whatsappUrl(full, phone)) },
    messenger: { label: T("Messenger"), icon: MessageCircle, tone: "bg-[#0084FF]", go: () => void messenger() },
    viber: { label: T("Viber"), icon: Phone, tone: "bg-[#7360F2]", go: () => void viber() },
    telegram: { label: T("Telegram"), icon: Send, tone: "bg-[#229ED9]", go: () => url && openExternal(telegramUrl(url, text)) },
    line: { label: T("LINE"), icon: MessageSquare, tone: "bg-[#06C755]", go: () => openExternal(lineUrl(full)) },
    sms: { label: T("SMS"), icon: MessageSquare, tone: "bg-slate-500", go: () => openExternal(smsUrl(full, phone)) },
    facebook: { label: T("Facebook"), icon: Facebook, tone: "bg-[#1877F2]", go: () => url && openExternal(facebookUrl(url)) },
    x: { label: "X", icon: AtSign, tone: "bg-black", go: () => url && openExternal(xUrl(url, text)) },
    vk: { label: "VK", icon: Users, tone: "bg-[#0077FF]", go: () => url && openExternal(vkUrl(url, `BabyCam.io — ${title}`)) },
    email: { label: t("shareHub.email"), icon: Mail, tone: "bg-slate-600", go: () => openExternal(mailUrl(email.trim(), `BabyCam.io — ${title}`, `${text}\n\n${url}`)) },
  };
  const apps = channelOrder(i18n.resolvedLanguage || i18n.language || navigator.language)
    .filter((id) => id !== "email")
    .slice(0, 7)
    .map((id) => ({ id, ...channels[id] }));

  const revoke = async (grant: Grant, silent = false) => {
    setBusyId(grant.id);
    try {
      const { disconnected } = await revokeAccess("share", grant.id);
      if (url && url === viewerLink(grant.access_code)) setUrl(null);
      if (!silent) toast({
        title: t("share.accessRevoked"),
        description: disconnected > 0 ? t("shareHub.revokedDisconnected", { count: disconnected }) : t("shareHub.revokedOnly"),
      });
      await loadGrants();
    } catch (e) {
      toast({ title: t("common.error"), description: e instanceof Error ? e.message : String(e), variant: "destructive" });
    } finally {
      setBusyId(null);
    }
  };

  /** Blocks the current "anyone with the link" grant and issues a fresh link + QR. */
  const newLink = async () => {
    const current = grants.find((grant) => grant.is_active && grant.shared_with_email === LINK_ACCESS_EMAIL);
    if (current) await revoke(current, true);
    setUrl(null);
    await prepare();
  };

  const activeGrants = grants.filter((grant) => grant.is_active);

  if (big && url) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          className="left-0 top-0 flex h-[100dvh] w-screen max-w-none translate-x-0 translate-y-0 flex-col items-center justify-center gap-5 rounded-none border-0 bg-white p-6 text-slate-900 sm:rounded-none"
          onClick={() => setBig(false)}
        >
          <DialogTitle className="text-center text-2xl font-bold first-letter:uppercase">{title}</DialogTitle>
          <DialogDescription className="sr-only">{t("shareFlow.scanHint")}</DialogDescription>
          <div data-testid="qr-big" className="rounded-2xl bg-white p-3 shadow-[0_0_0_1px_rgba(0,0,0,0.08)]">
            <QRCodeCanvas value={url} size={Math.min(window.innerWidth, window.innerHeight) * 0.78} level="M" marginSize={2} />
          </div>
          <p className="max-w-xs text-center text-base text-slate-600">{t("shareFlow.scanHint")}</p>
          <p className="text-sm text-slate-400">{t("shareFlow.tapToClose")}</p>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-testid="share-hub"
        className="max-h-[92dvh] w-[calc(100vw-1.5rem)] max-w-md grid-cols-[minmax(0,1fr)] gap-4 overflow-y-auto overflow-x-hidden rounded-2xl p-4 sm:p-5"
      >
        <DialogHeader className="text-left">
          <DialogTitle className="first-letter:uppercase">{heading || t("shareHub.title", { name: title })}</DialogTitle>
          <DialogDescription>{subheading || t("shareHub.subtitle")}</DialogDescription>
        </DialogHeader>

        {/* 1. QR code — for the phone right next to you */}
        <section className="flex flex-col items-center gap-3 rounded-2xl border bg-card p-4">
          {url ? (
            <button
              type="button"
              ref={qrWrap}
              onClick={() => setBig(true)}
              className="rounded-xl bg-white p-2 shadow-sm transition-transform active:scale-[0.98]"
              aria-label={t("shareFlow.showBig")}
              data-testid="qr"
            >
              <QRCodeCanvas value={url} size={196} level="M" marginSize={2} />
            </button>
          ) : (
            <div className="flex h-[212px] w-[212px] flex-col items-center justify-center gap-2 rounded-xl bg-muted text-center text-sm text-muted-foreground">
              {error ? (
                <>
                  <span className="px-3">{error}</span>
                  <Button size="sm" variant="outline" onClick={() => void prepare()}><RefreshCw className="mr-1 h-4 w-4" />{t("common.retry", "Retry")}</Button>
                </>
              ) : (
                <>
                  <Loader2 className="h-6 w-6 animate-spin" />
                  <span>{t("shareFlow.preparing")}</span>
                </>
              )}
            </div>
          )}
          <p className="w-full text-center text-xs text-muted-foreground">{t("shareFlow.scanHint")}</p>
          <div className="grid w-full grid-cols-3 gap-2">
            <Button variant="outline" size="sm" className="h-12 min-w-0 whitespace-normal px-1 text-xs leading-tight" disabled={!url} onClick={() => setBig(true)}>
              <Expand className="mr-1 h-4 w-4" />{t("shareFlow.showBig")}
            </Button>
            <Button variant="outline" size="sm" className="h-12 min-w-0 whitespace-normal px-1 text-xs leading-tight" disabled={!url} onClick={() => void sendQr()}>
              <ImageIcon className="mr-1 h-4 w-4" />{t("shareFlow.sendPicture")}
            </Button>
            <Button variant="outline" size="sm" className="h-12 min-w-0 whitespace-normal px-1 text-xs leading-tight" disabled={!url} onClick={() => void saveQr()}>
              <Download className="mr-1 h-4 w-4" />{t("shareHub.saveQr")}
            </Button>
          </div>
        </section>

        {/* 2. Send the link — phone's own share menu first, then popular apps */}
        <section className="space-y-3">
          <Button className="h-12 w-full text-base" disabled={!url} onClick={() => void sendLink()} data-testid="send-link">
            <Share2 className="mr-2 h-5 w-5" />{t("shareFlow.sendLink")}
          </Button>
          <div className="grid grid-cols-4 gap-2">
            {apps.map(({ id, label, icon: Icon, tone, go }) => (
              <button
                key={id}
                type="button"
                disabled={!url}
                onClick={go}
                data-channel={id}
                className="flex flex-col items-center gap-1.5 rounded-xl p-2 transition-colors hover:bg-muted active:bg-muted disabled:opacity-40"
              >
                <span className={`flex h-11 w-11 items-center justify-center rounded-full ${tone} text-white`}><Icon className="h-5 w-5" /></span>
                <span className="text-[11px] font-medium">{label}</span>
              </button>
            ))}
            <button
              type="button"
              disabled={!url}
              onClick={() => void copy()}
              data-channel="copy"
              className="flex flex-col items-center gap-1.5 rounded-xl p-2 transition-colors hover:bg-muted active:bg-muted disabled:opacity-40"
            >
              <span className="flex h-11 w-11 items-center justify-center rounded-full bg-primary text-primary-foreground">
                {copied ? <Check className="h-5 w-5" /> : <Copy className="h-5 w-5" />}
              </span>
              <span className="text-[11px] font-medium">{copied ? t("shareHub.copied") : t("shareHub.copyLink")}</span>
            </button>
          </div>
          {url && (
            <div className="flex items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2">
              <Link2 className="h-4 w-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate font-mono text-xs text-muted-foreground" data-testid="share-url">{url}</span>
            </div>
          )}
        </section>

        {/* 3. Direct to a number or email */}
        <details className="group rounded-xl border px-3 py-2">
          <summary className="flex cursor-pointer list-none items-center justify-between py-1 text-sm font-medium">
            {t("shareFlow.toPerson")}
            <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" />
          </summary>
          <div className="space-y-2 pb-1 pt-2">
            <div className="flex gap-2">
              <Input inputMode="tel" placeholder={t("shareHub.phonePlaceholder")} value={phone} onChange={(e) => setPhone(e.target.value)} />
              <Button variant="secondary" disabled={!url} onClick={() => openExternal(whatsappUrl(full, phone))} aria-label={T("WhatsApp")}><MessageCircle className="h-4 w-4" /></Button>
              <Button variant="secondary" disabled={!url} onClick={() => openExternal(smsUrl(full, phone))} aria-label={T("SMS")}><MessageSquare className="h-4 w-4" /></Button>
            </div>
            <div className="flex gap-2">
              <Input type="email" placeholder={t("shareHub.emailPlaceholder")} value={email} onChange={(e) => setEmail(e.target.value)} />
              <Button variant="secondary" disabled={!url} onClick={channels.email.go}><Mail className="mr-1 h-4 w-4" />{t("shareHub.email")}</Button>
            </div>
          </div>
        </details>

        {/* 4. Owner controls: who can watch, revoke, fresh link */}
        {owner && (
          <section className="space-y-2" data-testid="who-can-watch">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold">{t("shareFlow.whoCanWatch", { count: activeGrants.length })}</h3>
              <Button variant="ghost" size="sm" className="h-9 text-xs" onClick={() => void newLink()} disabled={preparing}>
                <RefreshCw className="mr-1 h-3.5 w-3.5" />{t("shareFlow.newLink")}
              </Button>
            </div>
            {activeGrants.length === 0 ? (
              <p className="text-xs text-muted-foreground">{t("shareFlow.noOneYet")}</p>
            ) : (
              <ul className="space-y-1.5">
                {activeGrants.map((grant) => (
                  <li key={grant.id} className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm">
                    <span className="min-w-0 truncate">
                      {grant.shared_with_email === LINK_ACCESS_EMAIL ? t("shareFlow.anyoneWithLink") : grantLabel(grant.shared_with_email)}
                    </span>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-9 shrink-0 text-destructive"
                      disabled={busyId === grant.id}
                      onClick={() => void revoke(grant)}
                    >
                      {busyId === grant.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="mr-1 h-4 w-4" />}
                      {t("shareFlow.remove")}
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            <p className="text-[11px] text-muted-foreground">{t("shareFlow.newLinkHint")}</p>
            <details className="group rounded-xl border px-3 py-2">
              <summary className="flex cursor-pointer list-none items-center justify-between py-1 text-sm font-medium">
                {t("shareFlow.emailInvites")}
                <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" />
              </summary>
              <div className="pt-2"><EmailInvite roomName={owner.roomName} roomId={owner.roomId} /></div>
            </details>
          </section>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default ShareHub;

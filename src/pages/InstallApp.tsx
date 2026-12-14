import { useState } from "react";
import { T } from "@/lib/tx";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { QRCodeSVG } from "qrcode.react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import ShareHub from "@/components/ShareHub";
import { copyText } from "@/lib/share";
import { APP_URL, INSTALL_URL, openInChrome, useInstall } from "@/lib/install";
import { ArrowLeft, CheckCircle2, Chrome, Copy, Download, MoreVertical, PlusSquare, Share, Share2, Smartphone } from "lucide-react";

const Step = ({ n, children }: { n: number; children: React.ReactNode }) => (
  <li className="flex items-start gap-3">
    <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[hsl(var(--brand-blue))] text-sm font-bold text-white">{n}</span>
    <span className="pt-0.5 text-sm leading-6 text-primary-foreground/85">{children}</span>
  </li>
);

const InstallApp = () => {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { toast } = useToast();
  const { env, canPrompt, installed, install } = useInstall();
  const [shareOpen, setShareOpen] = useState(false);
  const inAppName = env.inApp && env.inApp !== "other" ? env.inApp[0].toUpperCase() + env.inApp.slice(1) : t("install.thisApp");

  const doInstall = async () => {
    const outcome = await install();
    if (outcome === "accepted") toast({ title: t("install.done") });
  };

  const copyLink = async () => {
    if (await copyText(INSTALL_URL)) toast({ title: t("shareHub.linkCopied") });
  };

  const why = t("install.why", { returnObjects: true }) as string[];

  return (
    <div className="min-h-[100dvh] brand-gradient text-primary-foreground">
      <header className="flex items-center gap-3 px-5 py-4">
        <button onClick={() => (window.history.length > 1 ? navigate(-1) : navigate("/"))} className="touch-target" aria-label={T("Back")}>
          <ArrowLeft className="h-5 w-5" />
        </button>
        <span className="text-lg font-bold" style={{ fontFamily: "'Space Grotesk', sans-serif" }}>
          Baby<span className="text-[hsl(var(--brand-blue-light))]">Cam</span>.io
        </span>
      </header>

      <main className="mx-auto max-w-md space-y-6 px-5 pb-12 pt-4">
        <div className="flex flex-col items-center gap-3 text-center">
          <img src="/icon-192.png" alt="BabyCam" width={88} height={88} className="rounded-[22px] shadow-xl shadow-black/40" />
          <h1 className="text-2xl font-bold" data-testid="install-title">{installed ? t("install.installedTitle") : t("install.title")}</h1>
          <p className="text-sm text-primary-foreground/65">{installed ? t("install.installedBody") : t("install.subtitle")}</p>
        </div>

        {/* The one right action for this phone */}
        <section className="rounded-2xl border border-white/10 bg-white/5 p-5" data-testid="install-action">
          {installed ? (
            <Button size="lg" className="h-12 w-full bg-[hsl(var(--brand-blue))] text-base font-semibold text-white hover:bg-[hsl(var(--brand-blue-light))]" onClick={() => navigate("/dashboard")}>
              <CheckCircle2 className="mr-2 h-5 w-5" /> {t("install.openApp")}
            </Button>
          ) : env.inApp ? (
            <div className="space-y-4">
              <p className="font-semibold">{t("install.inAppTitle", { app: inAppName })}</p>
              <p className="text-sm text-primary-foreground/70">{t("install.inAppBody")}</p>
              {env.platform === "android" ? (
                <Button size="lg" className="h-12 w-full bg-[hsl(var(--brand-blue))] text-base font-semibold text-white" onClick={() => openInChrome(INSTALL_URL)}>
                  <Chrome className="mr-2 h-5 w-5" /> {t("install.openInChrome")}
                </Button>
              ) : (
                <ol className="space-y-3">
                  <Step n={1}>{t("install.iosInApp1")}</Step>
                  <Step n={2}>{t("install.iosInApp2")}</Step>
                </ol>
              )}
              <Button variant="outline" className="h-11 w-full border-white/20 bg-transparent text-primary-foreground" onClick={() => void copyLink()}>
                <Copy className="mr-2 h-4 w-4" /> {t("install.copyInstead")}
              </Button>
            </div>
          ) : canPrompt ? (
            <Button size="lg" className="h-14 w-full bg-[hsl(var(--brand-blue))] text-lg font-semibold text-white hover:bg-[hsl(var(--brand-blue-light))]" onClick={() => void doInstall()} data-testid="install-now">
              <Download className="mr-2 h-5 w-5" /> {t("install.installNow")}
            </Button>
          ) : env.platform === "ios" ? (
            <div className="space-y-4">
              <p className="font-semibold">{t("install.iosTitle")}</p>
              <ol className="space-y-3">
                <Step n={1}>{t("install.iosStep1")} <Share className="ml-1 inline h-4 w-4 align-text-bottom" /></Step>
                <Step n={2}>{t("install.iosStep2")} <PlusSquare className="ml-1 inline h-4 w-4 align-text-bottom" /></Step>
                <Step n={3}>{t("install.iosStep3")}</Step>
              </ol>
              {env.iosNonSafari && <p className="text-xs text-primary-foreground/60">{t("install.iosOtherBrowser")}</p>}
            </div>
          ) : env.platform === "android" ? (
            <div className="space-y-4">
              <p className="font-semibold">{t("install.androidTitle")}</p>
              <ol className="space-y-3">
                <Step n={1}>{t("install.androidStep1")} <MoreVertical className="ml-1 inline h-4 w-4 align-text-bottom" /></Step>
                <Step n={2}>{t("install.androidStep2")}</Step>
                <Step n={3}>{t("install.androidStep3")}</Step>
              </ol>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-3 text-center">
              <p className="font-semibold">{t("install.desktopTitle")}</p>
              <div className="rounded-xl bg-white p-3"><QRCodeSVG value={INSTALL_URL} size={168} marginSize={1} /></div>
              <p className="text-sm text-primary-foreground/65">{t("install.desktopBody")}</p>
            </div>
          )}
        </section>

        <section className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-primary-foreground/50">{t("install.whyTitle")}</p>
          {Array.isArray(why) && why.map((line) => (
            <div key={line} className="flex items-center gap-2 text-sm text-primary-foreground/75">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-green-400" /> {line}
            </div>
          ))}
        </section>

        {/* Tell other parents */}
        <section className="space-y-3 rounded-2xl border border-white/10 bg-white/5 p-5 text-center">
          <p className="font-semibold">{t("install.shareTitle")}</p>
          <p className="text-sm text-primary-foreground/65">{t("install.shareBody")}</p>
          <Button className="h-12 w-full bg-white text-base font-semibold text-slate-900 hover:bg-white/90" onClick={() => setShareOpen(true)} data-testid="share-app">
            <Share2 className="mr-2 h-5 w-5" /> {t("install.shareButton")}
          </Button>
          <p className="flex items-center justify-center gap-1 text-xs text-primary-foreground/50">
            <Smartphone className="h-3.5 w-3.5" /> {APP_URL.replace("https://", "")}/install
          </p>
        </section>
      </main>

      {shareOpen && (
        <ShareHub
          open={shareOpen}
          onOpenChange={setShareOpen}
          title="BabyCam.io"
          url={INSTALL_URL}
          heading={t("install.shareTitle")}
          subheading={t("install.shareBody")}
          message={t("install.shareMessage")}
        />
      )}
    </div>
  );
};

export default InstallApp;

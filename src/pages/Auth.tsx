import { useEffect, useState } from "react";
import { T } from "@/lib/tx";
import { authErrorMessage, isServerUnreachable } from "@/lib/authError";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { supabase } from "@/integrations/supabase/client";
import { MIN_PASSWORD_LENGTH, validateNewPassword } from "@/lib/password";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Video, ArrowLeft, Loader2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import LanguageSwitcher from "@/components/LanguageSwitcher";
import CopyrightFooter from "@/components/CopyrightFooter";

interface AuthProps {
  mode: "login" | "signup";
}

const Auth = ({ mode }: AuthProps) => {
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const { toast } = useToast();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [loading, setLoading] = useState(false);
  // "Forgot password?": null = normal sign-in, "email" = ask for the email, "code" = enter code + new password.
  const [reset, setReset] = useState<null | "email" | "code">(null);
  const [code, setCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  // Sign-in links in our own emails point at babycam.io/login?token_hash=…&type=… (not at the
  // auth server), so they never bounce to a wrong Site URL and mail scanners that open links
  // cannot use up the one-time token: it is only spent here, in the browser.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const tokenHash = params.get("token_hash");
    const type = params.get("type");
    if (!tokenHash || !type || !["magiclink", "signup", "email", "invite"].includes(type)) return;
    let cancelled = false;
    setLoading(true);
    (async () => {
      const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: type as "magiclink" | "signup" | "email" | "invite" });
      if (cancelled) return;
      setLoading(false);
      window.history.replaceState(null, "", window.location.pathname);
      if (error) {
        toast({ title: t("common.error"), description: T("This sign-in link has expired or was already used. Sign in with your password, or use Forgot password."), variant: "destructive" });
        return;
      }
      navigate("/dashboard");
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const sendResetCode = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      toast({ title: t("common.error"), description: T("Enter the email you signed up with."), variant: "destructive" });
      return;
    }
    setLoading(true);
    try {
      const { error } = await supabase.functions.invoke("password-reset", { body: { email: email.trim(), lang: i18n.language } });
      if (error) throw error;
      setReset("code");
      toast({ title: T("Check your email"), description: T("If an account uses this email, we sent a 6-digit code to it.") });
    } catch (err: any) {
      toast({ title: t("common.error"), description: isServerUnreachable(err) || err?.message ? authErrorMessage(err) : T("Could not send the code. Try again."), variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  const confirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      toast({ title: t("common.error"), description: T("The two passwords do not match."), variant: "destructive" });
      return;
    }
    setLoading(true);
    try {
      const problem = await validateNewPassword(newPassword);
      if (problem) throw new Error(problem);
      const { error: otpError } = await supabase.auth.verifyOtp({ email: email.trim().toLowerCase(), token: code.trim(), type: "recovery" });
      if (otpError) throw new Error(T("That code is wrong or has expired. Ask for a new one."));
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      toast({ title: T("Password changed"), description: T("You're signed in with your new password.") });
      navigate("/dashboard");
    } catch (err: any) {
      toast({ title: t("common.error"), description: authErrorMessage(err), variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  const sendConfirmation = async (address: string, reason: string) => {
    try {
      await supabase.functions.invoke("send-confirmation", { body: { email: address, lang: i18n.language, reason } });
    } catch {
      /* the built-in email is still sent as a fallback */
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      // Sign out any existing anonymous session first
      const { data: { session: currentSession } } = await supabase.auth.getSession();
      if (currentSession?.user?.is_anonymous) {
        await supabase.auth.signOut();
      }

      if (mode === "signup") {
        const { data: cfg } = await supabase.from("app_settings").select("setting_value").eq("setting_key", "app_config").maybeSingle();
        if ((cfg?.setting_value as any)?.signups_enabled === false) throw new Error("New sign-ups are paused right now. Please try again later.");
        const passwordProblem = await validateNewPassword(password);
        if (passwordProblem) throw new Error(passwordProblem);
        // The account is created by our create-account function, which sends the confirmation email
        // from babycam.io itself; Supabase's built-in mailer (a few emails an hour) is not involved.
        const { data, error } = await supabase.functions.invoke("create-account", {
          body: { email: email.trim(), password, displayName, lang: i18n.language },
        });
        if (error) {
          let message = error.message;
          try { message = (await (error as any).context?.json())?.error ?? message; } catch { /* keep message */ }
          throw new Error(message);
        }
        if (data?.status === "exists") {
          toast({ title: T("You already have an account"), description: T("This email is already registered. Sign in with your password, or tap Forgot password to get a code by email.") });
          navigate("/login");
          return;
        }
        toast({ title: t("auth.checkEmail"), description: t("auth.checkEmailDesc") });
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error && /not confirmed/i.test(error.message)) {
          await sendConfirmation(email, "login");
          toast({ title: t("auth.confirmFirst"), description: t("auth.confirmResent") });
          return;
        }
        if (error) throw error;
        navigate("/dashboard");
      }
    } catch (err: any) {
      toast({ title: t("common.error"), description: authErrorMessage(err), variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col brand-gradient text-primary-foreground">
      <header className="flex items-center justify-between px-5 py-4">
        <div className="flex items-center gap-3">
          <button onClick={() => navigate("/")} className="touch-target flex items-center justify-center">
            <ArrowLeft className="h-5 w-5" />
          </button>
          <div className="flex items-center gap-2">
            <Video className="h-6 w-6 text-[hsl(var(--brand-blue-light))]" />
            <span className="text-lg font-bold" style={{ fontFamily: "'Space Grotesk', sans-serif" }}>
              Baby<span className="text-[hsl(var(--brand-blue-light))]">Cam</span>.io
            </span>
          </div>
        </div>
        <LanguageSwitcher variant="light" />
      </header>

      <div className="flex flex-1 items-center justify-center px-5 pb-8">
        <div className="w-full max-w-sm">
          <h1 className="mb-2 text-2xl font-bold">
            {mode === "signup" ? t("auth.createAccount") : t("auth.welcomeBack")}
          </h1>
          <p className="mb-8 text-sm text-primary-foreground/60">
            {mode === "signup" ? t("auth.startMonitoring") : t("auth.signInDashboard")}
          </p>

          {reset === "email" && (
            <form onSubmit={sendResetCode} className="space-y-4">
              <p className="text-sm text-primary-foreground/80">{T("Enter your email and we'll send you a 6-digit code to choose a new password.")}</p>
              <div className="space-y-2">
                <Label htmlFor="reset-email" className="text-primary-foreground/80">{t("auth.email")}</Label>
                <Input id="reset-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={T("you@example.com")} required className="border-white/20 bg-white/10 text-primary-foreground placeholder:text-primary-foreground/40 focus:border-[hsl(var(--brand-blue))] touch-target" />
              </div>
              <Button type="submit" disabled={loading} className="w-full bg-[hsl(var(--brand-blue))] hover:bg-[hsl(var(--brand-blue-light))] text-white font-semibold touch-target">
                {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {T("Send me a code")}
              </Button>
              <button type="button" onClick={() => setReset(null)} className="w-full text-sm text-[hsl(var(--brand-blue-light))] underline touch-target">{T("Back to sign in")}</button>
            </form>
          )}
          {reset === "code" && (
            <form onSubmit={confirmReset} className="space-y-4">
              <p className="text-sm text-primary-foreground/80">{T("We sent a 6-digit code to")} <strong>{email.trim()}</strong>. {T("Enter it and choose a new password.")}</p>
              <div className="space-y-2">
                <Label htmlFor="reset-code" className="text-primary-foreground/80">{T("Code from the email")}</Label>
                <Input id="reset-code" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={10} value={code} onChange={(e) => setCode(e.target.value.replace(/\s/g, ""))} placeholder="123456" required className="border-white/20 bg-white/10 text-primary-foreground placeholder:text-primary-foreground/40 focus:border-[hsl(var(--brand-blue))] touch-target tracking-widest" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="new-password" className="text-primary-foreground/80">{T("New password")}</Label>
                <Input id="new-password" type="password" autoComplete="new-password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} minLength={MIN_PASSWORD_LENGTH} required className="border-white/20 bg-white/10 text-primary-foreground placeholder:text-primary-foreground/40 focus:border-[hsl(var(--brand-blue))] touch-target" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="confirm-password" className="text-primary-foreground/80">{T("Repeat new password")}</Label>
                <Input id="confirm-password" type="password" autoComplete="new-password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} minLength={MIN_PASSWORD_LENGTH} required className="border-white/20 bg-white/10 text-primary-foreground placeholder:text-primary-foreground/40 focus:border-[hsl(var(--brand-blue))] touch-target" />
              </div>
              <Button type="submit" disabled={loading} className="w-full bg-[hsl(var(--brand-blue))] hover:bg-[hsl(var(--brand-blue-light))] text-white font-semibold touch-target">
                {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {T("Save new password")}
              </Button>
              <button type="button" disabled={loading} onClick={() => void sendResetCode()} className="w-full text-sm text-[hsl(var(--brand-blue-light))] underline touch-target">{T("Send a new code")}</button>
              <button type="button" onClick={() => setReset(null)} className="w-full text-sm text-primary-foreground/60 underline touch-target">{T("Back to sign in")}</button>
            </form>
          )}

          {!reset && <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "signup" && (
              <div className="space-y-2">
                <Label htmlFor="name" className="text-primary-foreground/80">{t("auth.displayName")}</Label>
                <Input id="name" type="text" value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder={t("auth.yourName")} required className="border-white/20 bg-white/10 text-primary-foreground placeholder:text-primary-foreground/40 focus:border-[hsl(var(--brand-blue))] touch-target" />
              </div>
            )}
            <div className="space-y-2">
              <Label htmlFor="email" className="text-primary-foreground/80">{t("auth.email")}</Label>
              <Input id="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={T("you@example.com")} required className="border-white/20 bg-white/10 text-primary-foreground placeholder:text-primary-foreground/40 focus:border-[hsl(var(--brand-blue))] touch-target" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="password" className="text-primary-foreground/80">{t("auth.password")}</Label>
              <Input id="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" required minLength={mode === "signup" ? MIN_PASSWORD_LENGTH : 6} autoComplete={mode === "signup" ? "new-password" : "current-password"} className="border-white/20 bg-white/10 text-primary-foreground placeholder:text-primary-foreground/40 focus:border-[hsl(var(--brand-blue))] touch-target" />
            </div>
            {mode === "login" && (
              <div className="text-right">
                <button type="button" onClick={() => setReset("email")} className="text-sm text-[hsl(var(--brand-blue-light))] underline touch-target">
                  {T("Forgot password?")}
                </button>
              </div>
            )}

            <Button type="submit" disabled={loading} className="w-full bg-[hsl(var(--brand-blue))] hover:bg-[hsl(var(--brand-blue-light))] text-white font-semibold touch-target">
              {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {mode === "signup" ? t("auth.createBtn") : t("auth.signInBtn")}
            </Button>
            {mode === "signup" && (
              <p className="text-center text-xs leading-relaxed text-primary-foreground/60" data-testid="signup-consent">
                {T("By creating an account, you confirm you are at least 18 (or the age of majority where you live) and agree to the")}{" "}
                <button type="button" onClick={() => navigate("/terms")} className="underline">{T("Terms of Service")}</button>{" "}
                {T("and")}{" "}
                <button type="button" onClick={() => navigate("/privacy")} className="underline">{T("Privacy Policy")}</button>.{" "}
                {T("New accounts get a 60-day free trial; after that, Pro is required to keep using BabyCam.io.")}
              </p>
            )}
          </form>}

          {!reset && <p className="mt-6 text-center text-sm text-primary-foreground/50">
            {mode === "signup" ? (
              <>
                {t("auth.alreadyHaveAccount")}{" "}
                <button onClick={() => navigate("/login")} className="text-[hsl(var(--brand-blue-light))] underline">
                  {t("auth.signInLink")}
                </button>
              </>
            ) : (
              <>
                {t("auth.dontHaveAccount")}{" "}
                <button onClick={() => navigate("/signup")} className="text-[hsl(var(--brand-blue-light))] underline">
                  {t("auth.createOneLink")}
                </button>
              </>
            )}
          </p>}
        </div>
      </div>
      <CopyrightFooter variant="light" showLinks={false} />
    </div>
  );
};

export default Auth;

import { useLocation, useNavigate } from "react-router-dom";
import { Crown, LogOut, Mail } from "lucide-react";
import { T } from "@/lib/tx";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useAccess } from "@/hooks/use-access";
import { ALL_LANGUAGES } from "@/i18n";

/** Pages that stay open after a free trial ends: home, sign-in, plans and checkout, legal, help, shared viewer links. */
export const TRIAL_OPEN_PATHS = [
  /^\/$/, /^\/login/, /^\/signup/, /^\/pricing/, /^\/terms/, /^\/privacy/, /^\/disclaimer/, /^\/install/,
  /^\/troubleshoot/, /^\/admin/, /^\/viewer\//, /^\/invite/, /^\/download/, /^\/app$/, /^\/get$/, /^\/auth/,
];

const LANGUAGE_HOME = new Set(ALL_LANGUAGES.map((l) => l.code));

export const isTrialOpenPath = (pathname: string) =>
  TRIAL_OPEN_PATHS.some((re) => re.test(pathname)) || LANGUAGE_HOME.has(pathname.replace(/^\/|\/$/g, ""));

/** After the 60-day free trial, signed-in users without Pro see this screen instead of the app. */
const TrialGate = ({ children }: { children: React.ReactNode }) => {
  const { access } = useAccess();
  const { pathname } = useLocation();
  const navigate = useNavigate();

  if (!access?.locked || isTrialOpenPath(pathname)) return <>{children}</>;

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-5 bg-background px-6 text-center" data-testid="trial-ended">
      <Crown className="h-14 w-14 text-amber-500" />
      <h1 className="text-2xl font-bold">{T("Your free trial has ended")}</h1>
      <p className="max-w-sm text-muted-foreground">
        {T("Your 60-day free trial of BabyCam.io is over. Upgrade to Pro to keep using your cameras, live video and sharing. Your account and recordings are kept, so you can pick up right where you left off.")}
      </p>
      <Button size="lg" className="h-12 w-full max-w-xs bg-gradient-to-r from-amber-400 to-orange-500 font-bold text-slate-950" onClick={() => navigate("/pricing")}>
        <Crown className="mr-2 h-5 w-5" /> {T("Upgrade to Pro")}
      </Button>
      <div className="flex flex-wrap items-center justify-center gap-3 text-sm text-muted-foreground">
        <a href="mailto:ceo@babycam.io" className="inline-flex items-center gap-1 underline"><Mail className="h-4 w-4" /> ceo@babycam.io</a>
        <button type="button" className="inline-flex items-center gap-1 underline" onClick={() => void supabase.auth.signOut().then(() => navigate("/"))}>
          <LogOut className="h-4 w-4" /> {T("Sign out")}
        </button>
      </div>
      <p className="text-xs text-muted-foreground">
        <button type="button" className="underline" onClick={() => navigate("/terms")}>{T("Terms of Service")}</button>
      </p>
    </div>
  );
};

export default TrialGate;

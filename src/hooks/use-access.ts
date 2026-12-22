import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

export interface Access {
  pro: boolean;
  admin: boolean;
  locked: boolean;
  trialDays: number;
  daysLeft: number;
  trialEndsAt: Date | null;
}

const OPEN: Access = { pro: false, admin: false, locked: false, trialDays: 60, daysLeft: 60, trialEndsAt: null };

export const parseAccess = (raw: unknown): Access => {
  const r = (raw ?? {}) as Record<string, unknown>;
  return {
    pro: r.pro === true,
    admin: r.admin === true,
    locked: r.locked === true,
    trialDays: Number(r.trial_days) || 60,
    daysLeft: Math.max(0, Number(r.days_left) || 0),
    trialEndsAt: typeof r.trial_ends_at === "string" ? new Date(r.trial_ends_at) : null,
  };
};

/**
 * The signed-in user's plan status: Pro, admin, or free trial (days left, locked when it ended).
 * The server decides (my_access); if it can't be reached the app stays open rather than locking people out by mistake.
 */
export function useAccess() {
  const [access, setAccess] = useState<Access | null>(null);
  const [signedIn, setSignedIn] = useState(false);

  useEffect(() => {
    let alive = true;
    const load = async (hasUser: boolean) => {
      if (!alive) return;
      setSignedIn(hasUser);
      if (!hasUser) { setAccess(null); return; }
      const { data, error } = await supabase.rpc("my_access" as never);
      if (!alive) return;
      setAccess(error || !data ? OPEN : parseAccess(data));
    };
    supabase.auth.getSession().then(({ data }) => load(!!data.session?.user)).catch(() => load(false));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, session) => { void load(!!session?.user); });
    return () => { alive = false; sub.subscription.unsubscribe(); };
  }, []);

  return { access, signedIn };
}

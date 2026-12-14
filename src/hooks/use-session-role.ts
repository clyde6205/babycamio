import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

const CACHE_KEY = "babycam_is_admin";

function readCache(userId: string | undefined): boolean {
  if (!userId) return false;
  try {
    return localStorage.getItem(CACHE_KEY) === userId;
  } catch {
    return false;
  }
}

function writeCache(userId: string | undefined, isAdmin: boolean) {
  try {
    if (userId && isAdmin) localStorage.setItem(CACHE_KEY, userId);
    else localStorage.removeItem(CACHE_KEY);
  } catch {
    /* storage unavailable */
  }
}

/**
 * Who is signed in and whether they are the founder/admin.
 * The admin flag is remembered on the device so the App/Admin switch
 * appears instantly, then re-checked against the database.
 */
export function useSessionRole() {
  const [user, setUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let alive = true;

    const check = async (next: User | null) => {
      if (!alive) return;
      setUser(next);
      if (!next) {
        setIsAdmin(false);
        writeCache(undefined, false);
        setReady(true);
        return;
      }
      setIsAdmin(readCache(next.id));
      setReady(true);
      const { data, error } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", next.id)
        .eq("role", "admin");
      if (!alive || error) return;
      const admin = Boolean(data?.length);
      setIsAdmin(admin);
      writeCache(next.id, admin);
    };

    supabase.auth
      .getSession()
      .then(({ data }) => check(data.session?.user ?? null))
      .catch(() => check(null));

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      void check(session?.user ?? null);
    });

    return () => {
      alive = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  return { user, isAdmin, ready };
}

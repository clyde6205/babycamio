import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
type User = { id: string; email?: string; is_anonymous?: boolean; user_metadata?: Record<string, unknown> };

/**
 * Checks for an existing session. Never blocks the app — if no session exists,
 * loading completes with user=null so pages can still function.
 */
export function useAutoAuth() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;

    const init = async () => {
      try {
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.user && mounted) {
          setUser(session.user);
          // Sync Neon identity into BabyCam's app profile/subscription records.
          await supabase.rpc("sync_current_user");
        }
      } catch {
        // No session, that's fine
      }
      if (mounted) setLoading(false);
    };

    // Listen for auth changes
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (mounted) setUser(session?.user ?? null);
    });

    init();

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  return { user, loading };
}

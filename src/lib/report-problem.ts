import { supabase } from "@/integrations/supabase/client";

const recent = new Map<string, number>();

/** Send a problem to the founder's ops inbox (deduplicated, never throws). */
export function reportProblem(kind: string, message: string, context: Record<string, unknown> = {}) {
  try {
    const key = `${kind}:${message.slice(0, 200)}`;
    const now = Date.now();
    if ((recent.get(key) || 0) > now - 60_000) return;
    recent.set(key, now);
    const ctx = {
      path: typeof location !== "undefined" ? location.pathname.replace(/\/(invite-camera|invite|viewer|camera)\/[^/]+/, "/$1/[id]") : undefined,
      ua: typeof navigator !== "undefined" ? navigator.userAgent.slice(0, 160) : undefined,
      lang: typeof navigator !== "undefined" ? navigator.language : undefined,
      ...context,
    };
    void supabase.rpc("report_problem" as never, { _kind: kind, _message: message.slice(0, 2000), _context: ctx } as never);
  } catch {
    /* never break the app for telemetry */
  }
}

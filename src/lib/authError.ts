import { T } from "@/lib/tx";

/** English text shown when the BabyCam.io servers cannot be reached (translated through T). */
export const SERVER_UNREACHABLE =
  "We can't reach the BabyCam.io servers right now. Please check your internet connection and try again in a few minutes.";

type MaybeError = { name?: unknown; message?: unknown; status?: unknown } | null | undefined;

/**
 * True when a request never got a real answer from the server: no connection, DNS failure,
 * a paused or down backend (Supabase reports these as AuthRetryableFetchError / status 0),
 * or a 5xx gateway error. Wrong passwords and other real answers return false.
 */
export function isServerUnreachable(err: unknown): boolean {
  const e = err as MaybeError;
  if (!e) return false;
  const name = typeof e.name === "string" ? e.name : "";
  const message = typeof e.message === "string" ? e.message : "";
  const status = typeof e.status === "number" ? e.status : undefined;
  if (name === "AuthRetryableFetchError" || name === "FunctionsFetchError") return true;
  if (status === 0 || (status !== undefined && status >= 500)) return true;
  return /failed to fetch|load failed|networkerror|network request failed|fetch failed|err_name_not_resolved/i.test(message);
}

/** The message to show the user for a sign-in / sign-up / reset error. */
export function authErrorMessage(err: unknown): string {
  if (isServerUnreachable(err)) return T(SERVER_UNREACHABLE);
  const message = (err as MaybeError)?.message;
  return typeof message === "string" && message.trim() && message.trim() !== "{}" ? message : "Something went wrong";
}

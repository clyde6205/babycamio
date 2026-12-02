/**
 * Leaked-password protection using the Have I Been Pwned "range" API
 * (k-anonymity: only the first 5 characters of the SHA-1 hash leave the device,
 * never the password itself).
 */
export const MIN_PASSWORD_LENGTH = 8;

async function sha1Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
}

/** Number of times the password appears in known breaches; 0 if not found; null if the check could not run. */
export async function breachCount(password: string, fetcher: typeof fetch = fetch): Promise<number | null> {
  try {
    const hash = await sha1Hex(password);
    const prefix = hash.slice(0, 5);
    const suffix = hash.slice(5);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    const response = await fetcher(`https://api.pwnedpasswords.com/range/${prefix}`, {
      headers: { "Add-Padding": "true" },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!response.ok) return null;
    const body = await response.text();
    for (const line of body.split("\n")) {
      const [candidate, count] = line.trim().split(":");
      if (candidate === suffix) return Number(count) || 0;
    }
    return 0;
  } catch {
    return null;
  }
}

/** Returns an error message if the password must be rejected, otherwise null. */
export async function validateNewPassword(password: string, fetcher?: typeof fetch): Promise<string | null> {
  if (password.length < MIN_PASSWORD_LENGTH) {
    return `Use at least ${MIN_PASSWORD_LENGTH} characters.`;
  }
  const count = await breachCount(password, fetcher);
  if (count && count > 0) {
    return "This password has appeared in a data breach and is unsafe. Please choose a different one.";
  }
  // If the breach service is unreachable (offline / blocked network) we do not lock people out.
  return null;
}

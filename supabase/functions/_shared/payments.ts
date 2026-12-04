// Shared payment helpers for create-checkout, payment-webhook and payments-setup.
// Keys come from function secrets first, then from the encrypted Vault (Admin → Payments).
// deno-lint-ignore-file no-explicit-any

export type Billing = "monthly" | "annual";

export const USD_CENTS: Record<Billing, number> = { monthly: 1097, annual: 9900 };
// Philippine peso prices (centavos) for GCash / Maya / QR Ph — changeable in Admin → Payments.
export const DEFAULT_PHP_CENTAVOS: Record<Billing, number> = { monthly: 59900, annual: 549900 };

export async function paymentKey(supabase: any, name: string): Promise<string | null> {
  const env = Deno.env.get(name);
  if (env) return env;
  const { data, error } = await supabase.rpc("payment_key", { _name: name });
  if (error) return null;
  return typeof data === "string" && data ? data : null;
}

export async function phpCentavos(supabase: any, billing: Billing): Promise<number> {
  const raw = await paymentKey(supabase, billing === "annual" ? "PAYMONGO_ANNUAL_PHP_CENTAVOS" : "PAYMONGO_MONTHLY_PHP_CENTAVOS");
  const value = Number(raw);
  return Number.isInteger(value) && value >= 2000 ? value : DEFAULT_PHP_CENTAVOS[billing];
}

/**
 * Gives (or extends) Pro after a one-time payment. Paying early never loses days:
 * the new month/year starts when the current paid period ends.
 */
export async function activateProPeriod(
  supabase: any,
  opts: { userId: string; provider: string; billing: Billing; providerPaymentId: string; amountCents: number; currency: string; meta?: Record<string, unknown> },
): Promise<{ alreadyRecorded: boolean; periodEnd: string }> {
  const { data: existingPayment } = await supabase
    .from("payments").select("id").eq("payment_provider", opts.provider).eq("provider_payment_id", opts.providerPaymentId).maybeSingle();

  const { data: sub } = await supabase
    .from("subscriptions").select("id, plan, status, current_period_end").eq("user_id", opts.userId).maybeSingle();

  if (existingPayment) return { alreadyRecorded: true, periodEnd: sub?.current_period_end ?? "" };

  const now = new Date();
  const currentEnd = sub?.current_period_end ? new Date(sub.current_period_end) : null;
  const stillPro = sub?.plan === "pro" && ["active", "trialing"].includes(sub?.status) && currentEnd && currentEnd > now;
  const start = stillPro ? currentEnd! : now;
  const end = new Date(start);
  if (opts.billing === "annual") end.setFullYear(end.getFullYear() + 1);
  else end.setMonth(end.getMonth() + 1);

  const row = {
    plan: "pro",
    status: "active",
    payment_provider: opts.provider,
    provider_subscription_id: opts.providerPaymentId,
    current_period_start: stillPro ? sub!.current_period_end : now.toISOString(),
    current_period_end: end.toISOString(),
    // One-time payments do not renew by themselves; this lets reminders go out before expiry.
    cancel_at_period_end: true,
  };
  if (sub?.id) {
    const { error } = await supabase.from("subscriptions").update(row).eq("id", sub.id);
    if (error) throw error;
  } else {
    const { error } = await supabase.from("subscriptions").insert({ user_id: opts.userId, ...row });
    if (error) throw error;
  }

  const { error: payError } = await supabase.from("payments").insert({
    user_id: opts.userId,
    amount_cents: opts.amountCents,
    currency: opts.currency.toUpperCase(),
    payment_provider: opts.provider,
    provider_payment_id: opts.providerPaymentId,
    status: "succeeded",
    metadata: { billing: opts.billing, ...(opts.meta || {}) },
  });
  if (payError) console.error("[payments] could not record payment", payError.message);
  return { alreadyRecorded: false, periodEnd: end.toISOString() };
}

// ── PayPal ────────────────────────────────────────────────────────────────
export async function paypalBase(supabase: any): Promise<string> {
  const mode = (await paymentKey(supabase, "PAYPAL_MODE")) || "live";
  return mode === "sandbox" ? "https://api-m.sandbox.paypal.com" : "https://api-m.paypal.com";
}

export async function paypalToken(base: string, clientId: string, secret: string): Promise<string> {
  const res = await fetch(`${base}/v1/oauth2/token`, {
    method: "POST",
    headers: { Authorization: `Basic ${btoa(`${clientId}:${secret}`)}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: "grant_type=client_credentials",
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.access_token) throw new Error(body.error_description || `PayPal sign-in failed (${res.status})`);
  return body.access_token as string;
}

// ── PayMongo ──────────────────────────────────────────────────────────────
export const paymongoAuth = (secretKey: string) => `Basic ${btoa(`${secretKey}:`)}`;

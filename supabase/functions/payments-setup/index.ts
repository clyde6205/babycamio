// Admin → Payments: the founder pastes a provider key once; this checks it with the
// provider, creates the payment webhook automatically, stores every secret encrypted
// in Vault, and switches the matching payment buttons on for customers.
// deno-lint-ignore-file no-explicit-any
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { DEFAULT_PHP_CENTAVOS, paymentKey, paymongoAuth, paypalToken } from "../_shared/payments.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const STRIPE_EVENTS = [
  "checkout.session.completed", "invoice.paid", "invoice.payment_failed",
  "customer.subscription.updated", "customer.subscription.deleted",
];

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabase = createClient(supabaseUrl, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const token = (req.headers.get("Authorization") || "").replace("Bearer ", "");
    const { data: { user } } = await supabase.auth.getUser(token);
    if (!user) return json({ error: "Sign in required" }, 401);
    const { data: roles } = await supabase.from("user_roles").select("role").eq("user_id", user.id);
    if (!roles?.some((r: any) => r.role === "admin")) return json({ error: "Founder only" }, 403);

    const body = await req.json().catch(() => ({}));
    const action = String(body.action || "status");
    const webhookUrl = (provider: string) => `${supabaseUrl}/functions/v1/payment-webhook?provider=${provider}`;
    const save = async (name: string, value: string) => {
      const { error } = await supabase.rpc("payment_set_key", { _name: name, _value: value });
      if (error) throw new Error(error.message);
    };

    // ── Stripe: secret key → verify account → create webhook → store signing secret
    if (action === "connect_stripe") {
      const key = String(body.secretKey || "").trim();
      if (!/^(sk|rk)_(live|test)_/.test(key)) return json({ error: "That is not a Stripe secret key (it starts with sk_live_)." }, 400);
      const auth = { Authorization: `Bearer ${key}` };
      const acct = await fetch("https://api.stripe.com/v1/account", { headers: auth });
      const account = await acct.json();
      if (!acct.ok) return json({ error: account?.error?.message || "Stripe rejected the key" }, 400);
      const list = await (await fetch("https://api.stripe.com/v1/webhook_endpoints?limit=100", { headers: auth })).json();
      for (const old of list?.data || []) {
        if (old.url === webhookUrl("stripe")) await fetch(`https://api.stripe.com/v1/webhook_endpoints/${old.id}`, { method: "DELETE", headers: auth });
      }
      const form = new URLSearchParams({ url: webhookUrl("stripe"), description: "BabyCam.io Pro payments" });
      STRIPE_EVENTS.forEach((e, i) => form.append(`enabled_events[${i}]`, e));
      const hook = await fetch("https://api.stripe.com/v1/webhook_endpoints", {
        method: "POST", headers: { ...auth, "Content-Type": "application/x-www-form-urlencoded" }, body: form.toString(),
      });
      const endpoint = await hook.json();
      if (!hook.ok || !endpoint.secret) return json({ error: endpoint?.error?.message || "Could not create the Stripe webhook" }, 400);
      await save("STRIPE_SECRET_KEY", key);
      await save("STRIPE_WEBHOOK_SECRET", endpoint.secret);
      return await status(supabase, { connected: "stripe", account: account.settings?.dashboard?.display_name || account.email, live: key.includes("_live_") });
    }

    // ── PayPal: client id + secret → verify by signing in → store
    if (action === "connect_paypal") {
      const clientId = String(body.clientId || "").trim();
      const secret = String(body.clientSecret || "").trim();
      const mode = body.mode === "sandbox" ? "sandbox" : "live";
      if (clientId.length < 20 || secret.length < 20) return json({ error: "Paste both the PayPal Client ID and Secret." }, 400);
      const base = mode === "sandbox" ? "https://api-m.sandbox.paypal.com" : "https://api-m.paypal.com";
      try { await paypalToken(base, clientId, secret); }
      catch (e) { return json({ error: `PayPal rejected these keys (${(e as Error).message}). Check they are the ${mode === "live" ? "Live" : "Sandbox"} keys.` }, 400); }
      await save("PAYPAL_CLIENT_ID", clientId);
      await save("PAYPAL_CLIENT_SECRET", secret);
      await save("PAYPAL_MODE", mode);
      return await status(supabase, { connected: "paypal", live: mode === "live" });
    }

    // ── PayMongo (GCash, Maya, GrabPay, QR Ph, cards): secret key → create webhook → store
    if (action === "connect_paymongo") {
      const key = String(body.secretKey || "").trim();
      if (!/^sk_(live|test)_/.test(key)) return json({ error: "That is not a PayMongo secret key (it starts with sk_live_)." }, 400);
      const headers = { Authorization: paymongoAuth(key), "Content-Type": "application/json" };
      const listRes = await fetch("https://api.paymongo.com/v1/webhooks", { headers });
      const list = await listRes.json();
      if (!listRes.ok) return json({ error: list?.errors?.[0]?.detail || "PayMongo rejected the key" }, 400);
      let secretKey: string | null = null;
      const existing = (list.data || []).find((w: any) => w.attributes?.url === webhookUrl("paymongo"));
      if (existing) {
        secretKey = existing.attributes?.secret_key || null;
        if (existing.attributes?.status !== "enabled") {
          await fetch(`https://api.paymongo.com/v1/webhooks/${existing.id}/enable`, { method: "POST", headers });
        }
      }
      if (!secretKey) {
        const created = await fetch("https://api.paymongo.com/v1/webhooks", {
          method: "POST", headers,
          body: JSON.stringify({ data: { attributes: { url: webhookUrl("paymongo"), events: ["checkout_session.payment.paid"] } } }),
        });
        const hook = await created.json();
        if (!created.ok) return json({ error: hook?.errors?.[0]?.detail || "Could not create the PayMongo webhook" }, 400);
        secretKey = hook.data?.attributes?.secret_key || null;
      }
      if (!secretKey) return json({ error: "PayMongo did not return a webhook secret" }, 400);
      await save("PAYMONGO_SECRET_KEY", key);
      await save("PAYMONGO_WEBHOOK_SECRET", secretKey);
      return await status(supabase, { connected: "paymongo", live: key.startsWith("sk_live_") });
    }

    if (action === "set_php_prices") {
      const monthly = Math.round(Number(body.monthlyPhp) * 100);
      const annual = Math.round(Number(body.annualPhp) * 100);
      if (!(monthly >= 2000 && annual >= 2000)) return json({ error: "Enter peso prices of at least ₱20." }, 400);
      await save("PAYMONGO_MONTHLY_PHP_CENTAVOS", String(monthly));
      await save("PAYMONGO_ANNUAL_PHP_CENTAVOS", String(annual));
      return await status(supabase, {});
    }

    // ── Every saved key: list (masked), reveal one in full, set or remove any of them.
    if (action === "list_keys") {
      const { data, error } = await supabase.rpc("payment_key_list");
      if (error) return json({ error: error.message }, 500);
      return json({ keys: (data || []).map((k: any) => ({ name: k.name, last4: k.last4, updated_at: k.updated_at })) });
    }
    if (action === "reveal_key") {
      const name = String(body.name || "");
      // Show a saved key only after the founder re-enters their password (when the account has one).
      const hasPassword = (user.app_metadata?.providers || []).includes("email");
      if (hasPassword) {
        const probe = createClient(supabaseUrl, Deno.env.get("SUPABASE_ANON_KEY")!, { auth: { persistSession: false } });
        const { error: pwErr } = await probe.auth.signInWithPassword({ email: user.email!, password: String(body.password || "") });
        if (pwErr) return json({ error: "Wrong password" }, 403);
      }
      // Read through the allow-listed vault function only, never arbitrary function environment variables.
      const { data: value } = await supabase.rpc("payment_key", { _name: name });
      if (typeof value !== "string" || !value) return json({ error: "That key is not saved here" }, 404);
      console.log(`[payments-setup] reveal ${name} by ${user.id}`);
      return json({ value });
    }
    if (action === "set_key") {
      const name = String(body.name || "");
      const value = String(body.value || "").trim();
      if (!value || value.length > 4096 || /[\r\n\0]/.test(value)) return json({ error: "Paste a single-line value." }, 400);
      await save(name, value);
      console.log(`[payments-setup] set ${name} by ${user.id}`);
      return await status(supabase, {});
    }
    if (action === "remove_key") {
      await save(String(body.name || ""), "");
      console.log(`[payments-setup] remove ${String(body.name || "")} by ${user.id}`);
      return await status(supabase, {});
    }

    if (action === "disconnect") {
      const names: Record<string, string[]> = {
        stripe: ["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET"],
        paypal: ["PAYPAL_CLIENT_ID", "PAYPAL_CLIENT_SECRET", "PAYPAL_MODE"],
        paymongo: ["PAYMONGO_SECRET_KEY", "PAYMONGO_WEBHOOK_SECRET"],
      };
      for (const n of names[String(body.provider)] || []) await save(n, "");
      return await status(supabase, {});
    }

    return await status(supabase, {});
  } catch (err) {
    console.error("[payments-setup]", err);
    return json({ error: (err as Error).message || "Payments setup failed" }, 500);
  }
});

/** Reports which providers are ready (never the keys) and publishes it for the pricing page. */
async function status(supabase: any, extra: Record<string, unknown>) {
  const has = async (n: string) => Boolean(await paymentKey(supabase, n));
  const stripe = (await has("STRIPE_SECRET_KEY")) && (await has("STRIPE_WEBHOOK_SECRET"));
  const paypal = (await has("PAYPAL_CLIENT_ID")) && (await has("PAYPAL_CLIENT_SECRET"));
  const paymongo = (await has("PAYMONGO_SECRET_KEY")) && (await has("PAYMONGO_WEBHOOK_SECRET"));
  const monthly = Number(await paymentKey(supabase, "PAYMONGO_MONTHLY_PHP_CENTAVOS")) || DEFAULT_PHP_CENTAVOS.monthly;
  const annual = Number(await paymentKey(supabase, "PAYMONGO_ANNUAL_PHP_CENTAVOS")) || DEFAULT_PHP_CENTAVOS.annual;
  const paypalMode = (await paymentKey(supabase, "PAYPAL_MODE")) || "live";
  const methods = { stripe, paypal, paymongo, php_monthly: monthly / 100, php_annual: annual / 100, updated_at: new Date().toISOString() };
  await supabase.from("app_settings").upsert({ setting_key: "payment_methods", setting_value: methods }, { onConflict: "setting_key" });
  return json({ ...methods, paypal_mode: paypalMode, ...extra });
}

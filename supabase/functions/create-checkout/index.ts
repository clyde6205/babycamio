import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { activateProPeriod, type Billing, paymentKey, paymongoAuth, paypalBase, paypalToken, phpCentavos, USD_CENTS } from "../_shared/payments.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const PLAN_PRICES: Record<string, Record<string, number>> = {
  pro: {
    monthly: 1097,
    annual: 9900,
  },
};

function normalizeOrigin(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

function getCheckoutOrigin(req: Request): string {
  const configuredOrigins = [
    Deno.env.get("APP_BASE_URL"),
    ...(Deno.env.get("ALLOWED_CHECKOUT_ORIGINS") || "").split(","),
    "https://babycam.io",
    "https://www.babycam.io",
    "https://localhost",
    "capacitor://localhost",
    "http://localhost:5173",
    "http://localhost:4173",
    "http://localhost:8080",
    "http://127.0.0.1:5173",
    "http://127.0.0.1:8080",
  ]
    .map((origin) => normalizeOrigin(origin?.trim()))
    .filter((origin): origin is string => Boolean(origin));

  const requestedOrigin = normalizeOrigin(req.headers.get("origin"));
  if (requestedOrigin && configuredOrigins.includes(requestedOrigin)) return requestedOrigin;
  return normalizeOrigin(Deno.env.get("APP_BASE_URL")) || "https://babycam.io";
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return json({ error: "Unauthorized" }, 401);

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !supabaseKey) return json({ error: "Checkout service is not configured" }, 503);
    const supabase = createClient(supabaseUrl, supabaseKey);

    const token = authHeader.replace("Bearer ", "");
    const { data: { user }, error: authError } = await supabase.auth.getUser(token);
    if (authError || !user) return json({ error: "Invalid token" }, 401);

    const { provider, plan, billing = "monthly", action, orderId } = await req.json();

    // PayPal: the buyer approved the payment and came back — capture it and give Pro.
    if (action === "capture" && provider === "paypal") {
      if (typeof orderId !== "string" || !/^[A-Z0-9]{8,40}$/.test(orderId)) return json({ error: "Invalid PayPal order" }, 400);
      const clientId = await paymentKey(supabase, "PAYPAL_CLIENT_ID");
      const secret = await paymentKey(supabase, "PAYPAL_CLIENT_SECRET");
      if (!clientId || !secret) return json({ error: "PayPal not configured" }, 503);
      const base = await paypalBase(supabase);
      const accessToken = await paypalToken(base, clientId, secret);
      const orderRes = await fetch(`${base}/v2/checkout/orders/${orderId}`, { headers: { Authorization: `Bearer ${accessToken}` } });
      const order = await orderRes.json();
      if (!orderRes.ok) return json({ error: "PayPal order not found" }, 404);
      const unit = order.purchase_units?.[0];
      const [ownerId, orderBilling] = String(unit?.custom_id || "").split("|");
      if (ownerId !== user.id) return json({ error: "This payment belongs to another account" }, 403);
      const billingDone: Billing = orderBilling === "annual" ? "annual" : "monthly";
      let captured = order;
      if (order.status === "APPROVED") {
        const capRes = await fetch(`${base}/v2/checkout/orders/${orderId}/capture`, {
          method: "POST",
          headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json", "PayPal-Request-Id": `capture-${orderId}` },
        });
        captured = await capRes.json();
        if (!capRes.ok && captured?.details?.[0]?.issue !== "ORDER_ALREADY_CAPTURED") {
          return json({ error: "PayPal could not complete the payment", message: captured?.details?.[0]?.description || captured?.message }, 402);
        }
        if (!capRes.ok) {
          const again = await fetch(`${base}/v2/checkout/orders/${orderId}`, { headers: { Authorization: `Bearer ${accessToken}` } });
          captured = await again.json();
        }
      }
      if (captured.status !== "COMPLETED") return json({ error: "Payment not completed", status: captured.status }, 402);
      const capture = captured.purchase_units?.[0]?.payments?.captures?.[0];
      const paidCents = Math.round(Number(capture?.amount?.value || unit?.amount?.value || 0) * 100);
      if (paidCents < USD_CENTS[billingDone]) return json({ error: "Paid amount does not match the price" }, 402);
      const result = await activateProPeriod(supabase, {
        userId: user.id, provider: "paypal", billing: billingDone, providerPaymentId: capture?.id || orderId,
        amountCents: paidCents, currency: capture?.amount?.currency_code || "USD", meta: { paypal_order: orderId },
      });
      return json({ activated: true, provider: "paypal", periodEnd: result.periodEnd });
    }

    if (!provider || !plan || !PLAN_PRICES[plan]) return json({ error: "Invalid plan or provider" }, 400);
    if (!["monthly", "annual"].includes(billing)) return json({ error: "Invalid billing interval" }, 400);

    const priceAmount = PLAN_PRICES[plan][billing];
    if (provider === "stripe") {
      const { data: currentSubscription, error: subscriptionLookupError } = await supabase
        .from("subscriptions")
        .select("plan, status, current_period_end")
        .eq("user_id", user.id)
        .maybeSingle();
      if (subscriptionLookupError) throw subscriptionLookupError;
      const periodEnd = currentSubscription?.current_period_end
        ? new Date(currentSubscription.current_period_end).getTime()
        : 0;
      if (
        currentSubscription?.plan === "pro" &&
        ["active", "trialing"].includes(currentSubscription.status) &&
        (!periodEnd || periodEnd > Date.now())
      ) {
        return json({ error: "An active Pro subscription already exists. Manage it from your account instead." }, 409);
      }
    }
    const interval = billing === "annual" ? "year" : "month";
    const priceLabel = billing === "annual" ? "$99.00/year" : "$10.97/month";
    const origin = getCheckoutOrigin(req);

    switch (provider) {
      case "stripe": {
        const stripeKey = await paymentKey(supabase, "STRIPE_SECRET_KEY");
        if (!stripeKey) {
          return json({
            error: "Stripe not configured",
            message: "Stripe checkout is temporarily unavailable.",
          }, 503);
        }

        const stripeRes = await fetch("https://api.stripe.com/v1/checkout/sessions", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${stripeKey}`,
            "Content-Type": "application/x-www-form-urlencoded",
          },
          body: new URLSearchParams({
            mode: "subscription",
            customer_email: user.email!,
            "metadata[user_id]": user.id,
            "metadata[plan]": plan,
            "metadata[billing]": billing,
            "subscription_data[metadata][user_id]": user.id,
            "subscription_data[metadata][plan]": plan,
            "subscription_data[metadata][billing]": billing,
            "line_items[0][price_data][currency]": "usd",
            "line_items[0][price_data][unit_amount]": priceAmount.toString(),
            "line_items[0][price_data][recurring][interval]": interval,
            "line_items[0][price_data][product_data][name]": `BabyCam Pro (${billing === "annual" ? "Annual" : "Monthly"})`,
            "line_items[0][price_data][product_data][description]": `Private baby monitoring — ${priceLabel}`,
            "line_items[0][quantity]": "1",
            success_url: `${origin}/dashboard?payment=success`,
            cancel_url: `${origin}/pricing?payment=canceled`,
          }).toString(),
        });

        const session = await stripeRes.json();
        if (session.error) throw new Error(session.error.message);
        return json({ url: session.url, provider: "stripe" });
      }

      case "paypal": {
        const clientId = await paymentKey(supabase, "PAYPAL_CLIENT_ID");
        const secret = await paymentKey(supabase, "PAYPAL_CLIENT_SECRET");
        if (!clientId || !secret) return json({ error: "PayPal not configured", message: "PayPal is not switched on yet." }, 503);
        const base = await paypalBase(supabase);
        const accessToken = await paypalToken(base, clientId, secret);
        const value = (USD_CENTS[billing as Billing] / 100).toFixed(2);
        const orderRes = await fetch(`${base}/v2/checkout/orders`, {
          method: "POST",
          headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            intent: "CAPTURE",
            purchase_units: [{
              custom_id: `${user.id}|${billing}`,
              description: `BabyCam Pro — ${billing === "annual" ? "1 year" : "1 month"}`,
              amount: { currency_code: "USD", value },
            }],
            payment_source: {
              paypal: {
                experience_context: {
                  brand_name: "BabyCam.io",
                  shipping_preference: "NO_SHIPPING",
                  user_action: "PAY_NOW",
                  return_url: `${origin}/pricing?paypal=return`,
                  cancel_url: `${origin}/pricing?payment=canceled`,
                },
              },
            },
          }),
        });
        const order = await orderRes.json();
        if (!orderRes.ok) throw new Error(order?.details?.[0]?.description || order?.message || "PayPal order failed");
        const approve = (order.links || []).find((link: { rel: string; href: string }) => link.rel === "payer-action" || link.rel === "approve");
        if (!approve) throw new Error("PayPal did not return a payment page");
        return json({ url: approve.href, provider: "paypal" });
      }

      case "paymongo": {
        const secretKey = await paymentKey(supabase, "PAYMONGO_SECRET_KEY");
        if (!secretKey) return json({ error: "PayMongo not configured", message: "GCash / Maya payments are not switched on yet." }, 503);
        const amount = await phpCentavos(supabase, billing as Billing);
        const attempt = (methods: string[]) => fetch("https://api.paymongo.com/v1/checkout_sessions", {
          method: "POST",
          headers: { Authorization: paymongoAuth(secretKey), "Content-Type": "application/json" },
          body: JSON.stringify({ data: { attributes: {
            line_items: [{ currency: "PHP", amount, quantity: 1, name: `BabyCam Pro — ${billing === "annual" ? "1 year" : "1 month"}` }],
            payment_method_types: methods,
            description: "BabyCam.io Pro — Ultra HD baby monitor, no ads",
            success_url: `${origin}/dashboard?payment=success`,
            cancel_url: `${origin}/pricing?payment=canceled`,
            send_email_receipt: true,
            show_description: true,
            show_line_items: true,
            metadata: { user_id: user.id, billing },
          } } }),
        });
        // Not every merchant account has every method switched on; fall back to the common ones.
        let res = await attempt(["gcash", "paymaya", "grab_pay", "qrph", "card", "dob"]);
        if (!res.ok) res = await attempt(["gcash", "paymaya", "card"]);
        if (!res.ok) res = await attempt(["gcash", "card"]);
        const session = await res.json();
        if (!res.ok) throw new Error(session?.errors?.[0]?.detail || "PayMongo checkout failed");
        return json({ url: session.data.attributes.checkout_url, provider: "paymongo" });
      }

      case "mpesa": {
        return json({
          error: "M-Pesa checkout unavailable",
          message: "M-Pesa STK Push is not fully configured yet.",
        }, 503);
      }

      default:
        return json({ error: "Unsupported payment provider" }, 400);
    }
  } catch (err) {
    console.error("[CreateCheckout] Error:", err);
    return json({ error: "An error occurred processing your request" }, 500);
  }
});

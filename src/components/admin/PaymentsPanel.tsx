import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { CheckCircle2, CircleDashed, ExternalLink, Loader2 } from "lucide-react";

interface Status {
  stripe: boolean; paypal: boolean; paymongo: boolean; php_monthly: number; php_annual: number; paypal_mode?: string;
}

const call = async (body: Record<string, unknown>) => {
  const { data, error } = await supabase.functions.invoke("payments-setup", { body });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    const detail = ctx ? await ctx.json().catch(() => null) : null;
    throw new Error(detail?.error || error.message);
  }
  if (data?.error) throw new Error(data.error);
  return data as Status & { connected?: string; account?: string; live?: boolean; keys?: { name: string; last4: string; updated_at: string }[]; value?: string };
};

const Row = ({ ok, title, sub, children }: { ok: boolean; title: string; sub: string; children: React.ReactNode }) => (
  <Card className="space-y-3 p-4">
    <div className="flex items-start justify-between gap-3">
      <div>
        <h3 className="font-semibold">{title}</h3>
        <p className="text-xs text-muted-foreground">{sub}</p>
      </div>
      <span className={`flex shrink-0 items-center gap-1 rounded-full px-2 py-1 text-xs font-medium ${ok ? "bg-green-500/15 text-green-500" : "bg-muted text-muted-foreground"}`}>
        {ok ? <CheckCircle2 className="h-3.5 w-3.5" /> : <CircleDashed className="h-3.5 w-3.5" />}{ok ? "Live for customers" : "Off"}
      </span>
    </div>
    {children}
  </Card>
);


const PROVIDERS: { label: string; names: string[] }[] = [
  { label: "Stripe", names: ["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "STRIPE_PUBLISHABLE_KEY"] },
  { label: "PayPal", names: ["PAYPAL_CLIENT_ID", "PAYPAL_CLIENT_SECRET", "PAYPAL_MODE", "PAYPAL_WEBHOOK_ID"] },
  { label: "PayMongo (GCash, Maya)", names: ["PAYMONGO_SECRET_KEY", "PAYMONGO_WEBHOOK_SECRET", "PAYMONGO_PUBLIC_KEY"] },
  { label: "Xendit", names: ["XENDIT_SECRET_KEY", "XENDIT_CALLBACK_TOKEN"] },
  { label: "Paddle", names: ["PADDLE_API_KEY", "PADDLE_WEBHOOK_SECRET", "PADDLE_CLIENT_TOKEN", "PADDLE_PRICE_ID"] },
  { label: "Flutterwave", names: ["FLW_SECRET_KEY", "FLW_PUBLIC_KEY", "FLW_WEBHOOK_HASH"] },
  { label: "Razorpay (UPI)", names: ["RAZORPAY_KEY_ID", "RAZORPAY_KEY_SECRET", "RAZORPAY_WEBHOOK_SECRET"] },
  { label: "Paystack", names: ["PAYSTACK_SECRET_KEY", "PAYSTACK_PUBLIC_KEY"] },
  { label: "Lemon Squeezy", names: ["LEMONSQUEEZY_API_KEY", "LEMONSQUEEZY_WEBHOOK_SECRET", "LEMONSQUEEZY_STORE_ID"] },
  { label: "Square", names: ["SQUARE_ACCESS_TOKEN", "SQUARE_LOCATION_ID", "SQUARE_WEBHOOK_SIGNATURE_KEY"] },
  { label: "M-Pesa", names: ["MPESA_CONSUMER_KEY", "MPESA_CONSUMER_SECRET", "MPESA_SHORTCODE", "MPESA_PASSKEY"] },
  { label: "BitPay and Coinbase Commerce", names: ["BITPAY_API_TOKEN", "COINBASE_COMMERCE_API_KEY", "COINBASE_COMMERCE_WEBHOOK_SECRET"] },
];

/** Founder: every payment key in one list. Saved values are masked; Show reveals one after the password is re-entered. */
const AllKeys = () => {
  const { toast } = useToast();
  const [saved, setSaved] = useState<Record<string, string>>({});
  const [shown, setShown] = useState<Record<string, string>>({});
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await call({ action: "list_keys" });
      setSaved(Object.fromEntries((r.keys || []).map((k) => [k.name, k.last4])));
    } catch (e) { toast({ title: "Keys", description: (e as Error).message, variant: "destructive" }); }
  }, [toast]);
  useEffect(() => { void load(); }, [load]);

  const act = async (name: string, body: Record<string, unknown>, done: string) => {
    setBusy(name);
    try { await call(body); toast({ title: done }); setDraft((d) => ({ ...d, [name]: "" })); setShown((s) => { const n = { ...s }; delete n[name]; return n; }); await load(); }
    catch (e) { toast({ title: name, description: (e as Error).message, variant: "destructive" }); }
    finally { setBusy(null); }
  };
  const reveal = async (name: string) => {
    setBusy(name);
    try {
      const r = await call({ action: "reveal_key", name, password });
      setShown((s) => ({ ...s, [name]: r.value || "" }));
      setTimeout(() => setShown((s) => { const n = { ...s }; delete n[name]; return n; }), 30000);
    } catch (e) { toast({ title: "Not shown", description: (e as Error).message, variant: "destructive" }); }
    finally { setBusy(null); }
  };

  return (
    <Card className="space-y-4 p-4" data-testid="all-keys">
      <div>
        <h3 className="font-semibold">All payment keys</h3>
        <p className="text-xs text-muted-foreground">
          Every key for every provider. Saved values show their last 4 characters. Type your password once, then tap Show to see a full value for 30 seconds. Type a new value and tap Save to change it.
        </p>
        <Input className="mt-2 max-w-xs" type="password" autoComplete="current-password" placeholder="Your password, to show values" value={password} onChange={(e) => setPassword(e.target.value)} />
      </div>
      {PROVIDERS.map((p) => (
        <div key={p.label} className="space-y-2">
          <h4 className="text-sm font-medium">{p.label}</h4>
          {p.names.map((n) => (
            <div key={n} className="flex flex-wrap items-center gap-2 text-sm">
              <div className="min-w-[14rem] flex-1">
                <div className="font-mono text-xs">{n}</div>
                <div className="break-all text-xs text-muted-foreground">{saved[n] ? (shown[n] ?? `••••${saved[n]}`) : "not set"}</div>
              </div>
              {saved[n] && <Button size="sm" variant="outline" disabled={busy === n} onClick={() => (shown[n] !== undefined ? setShown((s) => { const x = { ...s }; delete x[n]; return x; }) : void reveal(n))}>{shown[n] !== undefined ? "Hide" : "Show"}</Button>}
              <Input className="w-56" placeholder={saved[n] ? "Replace…" : "Paste here"} value={draft[n] || ""} onChange={(e) => setDraft({ ...draft, [n]: e.target.value })} />
              <Button size="sm" disabled={!draft[n] || busy === n} onClick={() => void act(n, { action: "set_key", name: n, value: draft[n] }, `${n} saved`)}>Save</Button>
              {saved[n] && <Button size="sm" variant="ghost" disabled={busy === n} onClick={() => { if (confirm(`Remove ${n}?`)) void act(n, { action: "remove_key", name: n }, `${n} removed`); }}>Remove</Button>}
            </div>
          ))}
        </div>
      ))}
    </Card>
  );
};

/** Founder: switch payment providers on by pasting one key; webhooks are created automatically. */
const PaymentsPanel = () => {
  const { toast } = useToast();
  const [status, setStatus] = useState<Status | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [form, setForm] = useState({ stripe: "", ppId: "", ppSecret: "", ppMode: "live", paymongo: "", phpM: "", phpA: "" });

  const load = useCallback(async () => {
    try { setStatus(await call({ action: "status" })); }
    catch (e) { toast({ title: "Payments", description: (e as Error).message, variant: "destructive" }); }
  }, [toast]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (status) setForm((f) => ({ ...f, phpM: f.phpM || String(status.php_monthly), phpA: f.phpA || String(status.php_annual) }));
  }, [status]);

  const run = async (key: string, body: Record<string, unknown>, done: string) => {
    setBusy(key);
    try {
      const result = await call(body);
      setStatus(result);
      toast({ title: done, description: result.account ? `Account: ${result.account}${result.live === false ? " (test mode)" : ""}` : undefined });
      setForm((f) => ({ ...f, stripe: "", ppSecret: "", paymongo: "" }));
    } catch (e) {
      toast({ title: "Not connected", description: (e as Error).message, variant: "destructive" });
    } finally { setBusy(null); }
  };

  if (!status) return <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin" /></div>;

  return (
    <div className="space-y-4" data-testid="payments-panel">
      <p className="text-sm text-muted-foreground">
        Paste a key once. BabyCam checks it with the provider, creates the payment webhook for you, stores it encrypted,
        and the payment button appears on the Pricing page. Pro switches on by itself after each payment.
      </p>

      <Row ok={status.paymongo} title="GCash · Maya · GrabPay · QR Ph (PayMongo)" sub="Philippines — paid in pesos, 1 month or 1 year of Pro">
        <div className="flex gap-2">
          <Input type="password" placeholder="PayMongo secret key (sk_live_…)" value={form.paymongo} onChange={(e) => setForm({ ...form, paymongo: e.target.value })} />
          <Button disabled={!form.paymongo || !!busy} onClick={() => void run("paymongo", { action: "connect_paymongo", secretKey: form.paymongo }, "GCash / Maya switched on")}>
            {busy === "paymongo" ? <Loader2 className="h-4 w-4 animate-spin" /> : status.paymongo ? "Replace" : "Connect"}
          </Button>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">Prices ₱</span>
          <Input className="w-28" inputMode="decimal" value={form.phpM} onChange={(e) => setForm({ ...form, phpM: e.target.value })} aria-label="Monthly price in pesos" />
          <span className="text-muted-foreground">/month</span>
          <Input className="w-28" inputMode="decimal" value={form.phpA} onChange={(e) => setForm({ ...form, phpA: e.target.value })} aria-label="Yearly price in pesos" />
          <span className="text-muted-foreground">/year</span>
          <Button size="sm" variant="outline" disabled={!!busy} onClick={() => void run("php", { action: "set_php_prices", monthlyPhp: form.phpM, annualPhp: form.phpA }, "Peso prices saved")}>Save</Button>
        </div>
        <a className="inline-flex items-center gap-1 text-xs text-primary underline" href="https://dashboard.paymongo.com/developers" target="_blank" rel="noreferrer">Get the key: PayMongo → Developers → API keys <ExternalLink className="h-3 w-3" /></a>
      </Row>

      <Row ok={status.stripe} title="Card · Apple Pay · Google Pay (Stripe)" sub="Worldwide — US$10.97/month or US$99/year, renews automatically">
        <div className="flex gap-2">
          <Input type="password" placeholder="Stripe secret key (sk_live_…)" value={form.stripe} onChange={(e) => setForm({ ...form, stripe: e.target.value })} />
          <Button disabled={!form.stripe || !!busy} onClick={() => void run("stripe", { action: "connect_stripe", secretKey: form.stripe }, "Stripe switched on")}>
            {busy === "stripe" ? <Loader2 className="h-4 w-4 animate-spin" /> : status.stripe ? "Replace" : "Connect"}
          </Button>
        </div>
        <a className="inline-flex items-center gap-1 text-xs text-primary underline" href="https://dashboard.stripe.com/apikeys" target="_blank" rel="noreferrer">Get the key: Stripe → Developers → API keys <ExternalLink className="h-3 w-3" /></a>
      </Row>

      <Row ok={status.paypal} title="PayPal" sub={`Worldwide — US$10.97 for 1 month or US$99 for 1 year${status.paypal ? ` · ${status.paypal_mode === "sandbox" ? "test mode" : "live"}` : ""}`}>
        <Input placeholder="PayPal Client ID" value={form.ppId} onChange={(e) => setForm({ ...form, ppId: e.target.value })} />
        <div className="flex gap-2">
          <Input type="password" placeholder="PayPal Secret" value={form.ppSecret} onChange={(e) => setForm({ ...form, ppSecret: e.target.value })} />
          <select className="rounded-md border bg-background px-2 text-sm" value={form.ppMode} onChange={(e) => setForm({ ...form, ppMode: e.target.value })} aria-label="PayPal mode">
            <option value="live">Live</option><option value="sandbox">Test</option>
          </select>
          <Button disabled={!form.ppId || !form.ppSecret || !!busy} onClick={() => void run("paypal", { action: "connect_paypal", clientId: form.ppId, clientSecret: form.ppSecret, mode: form.ppMode }, "PayPal switched on")}>
            {busy === "paypal" ? <Loader2 className="h-4 w-4 animate-spin" /> : status.paypal ? "Replace" : "Connect"}
          </Button>
        </div>
        <a className="inline-flex items-center gap-1 text-xs text-primary underline" href="https://developer.paypal.com/dashboard/applications/live" target="_blank" rel="noreferrer">Get the keys: PayPal Developer → Apps &amp; Credentials → Live → Create App <ExternalLink className="h-3 w-3" /></a>
      </Row>
      <AllKeys />
    </div>
  );
};

export default PaymentsPanel;

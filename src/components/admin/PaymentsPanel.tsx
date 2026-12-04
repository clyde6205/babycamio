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
  return data as Status & { connected?: string; account?: string; live?: boolean };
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
    </div>
  );
};

export default PaymentsPanel;

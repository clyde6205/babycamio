import { useCallback, useEffect, useMemo, useState } from "react";
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import {
  Activity, Users, Radio, Crown, HardDrive, Share2, DollarSign, Globe2, Smartphone, Languages,
  RefreshCw, Search, ExternalLink, Rocket, MailWarning, Camera, Loader2, ShieldCheck,
} from "lucide-react";

type Bucket = { k: string; n: number };
interface Metrics {
  generated_at: string;
  users_total: number; users_24h: number; users_7d: number; users_30d: number;
  online_now: number; active_24h: number; active_7d: number; unconfirmed: number;
  pro_active: number; pro_by_provider: Record<string, number>;
  rooms_total: number; rooms_7d: number; cameras_live: number; cameras_seen_24h: number;
  recordings_total: number; snapshots_total: number; storage_bytes: number;
  shares_active: number; invitations_30d: number; referrals_pending: number;
  revenue_30d: Record<string, number>; revenue_all: Record<string, number>;
  signups_by_day: { day: string; n: number }[];
  languages: Bucket[]; timezones: Bucket[]; platforms: Bucket[];
  live_cameras: { room: string; owner: string; network: string; quality: string; battery: number | null; streaming: boolean; last: string }[];
}
interface UserRow {
  user_id: string; email: string; display_name: string | null; created_at: string; last_sign_in_at: string | null;
  last_seen_at: string | null; confirmed: boolean; plan: string; plan_provider: string | null; plan_ends: string | null;
  rooms: number; recordings: number; language: string | null; timezone: string | null; platform: string | null; is_admin: boolean;
}

const fmtBytes = (b: number) => (b >= 1e9 ? `${(b / 1e9).toFixed(2)} GB` : b >= 1e6 ? `${(b / 1e6).toFixed(1)} MB` : `${Math.round(b / 1e3)} KB`);
const fmtMoney = (m: Record<string, number>) => {
  const entries = Object.entries(m || {});
  if (!entries.length) return "0";
  return entries.map(([c, cents]) => `${(cents / 100).toLocaleString(undefined, { maximumFractionDigits: 2 })} ${c}`).join(" · ");
};
const ago = (iso: string | null) => {
  if (!iso) return "never";
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
};

type TileProps = { icon: typeof Users; label: string; value: string | number; sub?: string; tone?: string; onClick?: () => void };

/** A number card. With onClick it opens the list behind the number. */
const Tile = ({ icon: Icon, label, value, sub, tone = "text-primary", onClick }: TileProps) => {
  const body = (
    <>
      <div className="mb-1 flex items-center gap-2">
        <Icon className={`h-4 w-4 ${tone}`} />
        <span className="text-[11px] uppercase tracking-wider text-muted-foreground">{label}</span>
        {onClick && <span aria-hidden className="ml-auto text-muted-foreground">›</span>}
      </div>
      <p className="text-2xl font-bold tabular-nums">{value}</p>
      {sub && <p className="mt-0.5 text-xs text-muted-foreground">{sub}</p>}
    </>
  );
  if (!onClick) return <Card className="p-4">{body}</Card>;
  return (
    <Card className="p-0">
      <button type="button" onClick={onClick} data-testid={`tile-${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`} className="h-full w-full rounded-lg p-4 text-left transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
        {body}
      </button>
    </Card>
  );
};

const BucketList = ({ title, icon: Icon, rows }: { title: string; icon: typeof Users; rows: Bucket[] }) => {
  const max = Math.max(1, ...rows.map((r) => r.n));
  return (
    <Card className="p-4">
      <div className="mb-3 flex items-center gap-2 text-sm font-semibold"><Icon className="h-4 w-4 text-primary" />{title}</div>
      <div className="space-y-1.5">
        {rows.length === 0 && <p className="text-xs text-muted-foreground">No data yet</p>}
        {rows.slice(0, 12).map((r) => (
          <div key={r.k} className="flex items-center gap-2 text-xs">
            <span className="w-32 shrink-0 truncate" title={r.k}>{r.k}</span>
            <div className="h-2 flex-1 rounded bg-muted"><div className="h-2 rounded bg-primary" style={{ width: `${(r.n / max) * 100}%` }} /></div>
            <span className="w-8 text-right tabular-nums">{r.n}</span>
          </div>
        ))}
      </div>
    </Card>
  );
};

const QUICK_LINKS = [
  { label: "Vercel Analytics (visitors, countries)", href: "https://vercel.com/clydeusazohomailcoms-projects/babycamio-staging/analytics" },
  { label: "Vercel Speed Insights", href: "https://vercel.com/clydeusazohomailcoms-projects/babycamio-staging/speed-insights" },
  { label: "Vercel Deployments & logs", href: "https://vercel.com/clydeusazohomailcoms-projects/babycamio-staging" },
  { label: "Google Search Console", href: "https://search.google.com/search-console?resource_id=sc-domain:babycam.io" },
  { label: "Bing Webmaster Tools", href: "https://www.bing.com/webmasters?siteUrl=https://babycam.io/" },
  { label: "LiveKit Cloud", href: "https://cloud.livekit.io" },
  { label: "GitHub repo", href: "https://github.com/clyde6205/babycamio" },
];

type AdminTab = "users" | "rooms" | "subs" | "referrals" | "payments";

const CommandCenter = ({ onOpenTab }: { onOpenTab?: (tab: AdminTab) => void } = {}) => {
  const { toast } = useToast();
  const [m, setM] = useState<Metrics | null>(null);
  const [users, setUsers] = useState<UserRow[]>([]);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [auto, setAuto] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [{ data: metrics, error: mErr }, { data: list, error: uErr }] = await Promise.all([
      supabase.rpc("founder_metrics" as never),
      supabase.rpc("founder_users" as never, { _search: q || null, _limit: 500 } as never),
    ]);
    if (mErr || uErr) setError((mErr || uErr)!.message);
    else setError(null);
    if (metrics) setM(metrics as unknown as Metrics);
    if (list) setUsers(list as unknown as UserRow[]);
    setLoading(false);
  }, [q]);

  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!auto) return;
    const id = window.setInterval(() => void load(), 15_000);
    return () => clearInterval(id);
  }, [auto, load]);

  const setPro = async (u: UserRow, days: number) => {
    setBusy(u.user_id);
    const { error: e } = await supabase.rpc("founder_set_pro" as never, { _user_id: u.user_id, _days: days } as never);
    setBusy(null);
    if (e) toast({ title: "Failed", description: e.message, variant: "destructive" });
    else { toast({ title: days > 0 ? `Pro granted for ${days} days` : "Pro removed", description: u.email }); void load(); }
  };

  const chart = useMemo(() => (m?.signups_by_day || []).map((d) => ({ day: d.day.slice(5), n: d.n })), [m]);
  const showCustomers = () => document.getElementById("cc-customers")?.scrollIntoView({ behavior: "smooth", block: "start" });
  const conversion = m && m.users_total ? ((m.pro_active / m.users_total) * 100).toFixed(1) : "0";

  if (loading) return <div className="flex justify-center py-16"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground" /></div>;
  if (error && !m) return <Card className="p-6 text-sm text-destructive">Command Center unavailable: {error}</Card>;
  if (!m) return null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-2 text-sm">
          <span className="relative flex h-2.5 w-2.5"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-green-500 opacity-60" /><span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-green-500" /></span>
          Live · updated {new Date(m.generated_at).toLocaleTimeString()}
        </div>
        <div className="ml-auto flex gap-2">
          <Button size="sm" variant={auto ? "default" : "outline"} onClick={() => setAuto(!auto)}>{auto ? "Auto 15s: on" : "Auto: off"}</Button>
          <Button size="sm" variant="outline" onClick={() => void load()}><RefreshCw className="mr-1 h-3.5 w-3.5" />Refresh</Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-6">
        <Tile icon={Activity} label="Online now" value={m.online_now} sub="app open, last 5 min" tone="text-green-500" />
        <Tile onClick={() => onOpenTab?.("rooms")} icon={Radio} label="Cameras live" value={m.cameras_live} sub={`${m.cameras_seen_24h} seen in 24h`} tone="text-red-500" />
        <Tile onClick={showCustomers} icon={Users} label="Accounts" value={m.users_total} sub={`+${m.users_24h} today · +${m.users_7d} 7d · +${m.users_30d} 30d`} />
        <Tile onClick={showCustomers} icon={Users} label="Active" value={m.active_7d} sub={`${m.active_24h} in 24h · 7-day actives`} />
        <Tile onClick={() => onOpenTab?.("subs")} icon={Crown} label="Pro" value={m.pro_active} sub={`${conversion}% conversion`} tone="text-amber-500" />
        <Tile onClick={() => onOpenTab?.("payments")} icon={DollarSign} label="Revenue 30d" value={fmtMoney(m.revenue_30d)} sub={`all-time ${fmtMoney(m.revenue_all)}`} tone="text-emerald-500" />
        <Tile onClick={() => onOpenTab?.("rooms")} icon={Camera} label="Rooms" value={m.rooms_total} sub={`+${m.rooms_7d} in 7d`} />
        <Tile icon={HardDrive} label="Cloud storage" value={fmtBytes(m.storage_bytes)} sub={`${m.recordings_total} files · ${m.snapshots_total} snapshots`} />
        <Tile icon={Share2} label="Active shares" value={m.shares_active} sub={`${m.invitations_30d} invites 30d`} />
        <Tile onClick={showCustomers} icon={MailWarning} label="Unconfirmed" value={m.unconfirmed} sub="signed up, email not confirmed" tone="text-orange-500" />
        <Tile onClick={() => onOpenTab?.("referrals")} icon={Rocket} label="Referrals pending" value={m.referrals_pending} />
        <Tile icon={ShieldCheck} label="Pro sources" value={Object.keys(m.pro_by_provider || {}).length ? Object.entries(m.pro_by_provider || {}).map(([k, v]) => `${k}:${v}`).join(" ") : "—"} />
      </div>

      <Card className="p-4">
        <div className="mb-2 text-sm font-semibold">New signups — last 30 days</div>
        <div className="h-40">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chart} margin={{ left: -20, right: 8, top: 4, bottom: 0 }}>
              <XAxis dataKey="day" tick={{ fontSize: 10 }} interval={4} />
              <YAxis allowDecimals={false} tick={{ fontSize: 10 }} />
              <Tooltip />
              <Area type="monotone" dataKey="n" name="Signups" stroke="hsl(var(--primary))" fill="hsl(var(--primary))" fillOpacity={0.2} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </Card>

      <div className="grid gap-3 md:grid-cols-3">
        <BucketList title="Where users are (timezone)" icon={Globe2} rows={m.timezones} />
        <BucketList title="App language" icon={Languages} rows={m.languages} />
        <BucketList title="Devices" icon={Smartphone} rows={m.platforms} />
      </div>

      <Card className="p-4">
        <div className="mb-3 flex items-center gap-2 text-sm font-semibold"><Radio className="h-4 w-4 text-red-500" />Cameras online (last 10 min)</div>
        {m.live_cameras.length === 0 ? <p className="text-xs text-muted-foreground">No cameras online right now.</p> : (
          <div className="space-y-2">
            {m.live_cameras.map((c) => (
              <div key={c.room + c.last} className="flex flex-wrap items-center gap-2 text-xs">
                <Badge variant={c.streaming ? "destructive" : "secondary"}>{c.streaming ? "LIVE" : "idle"}</Badge>
                <span className="font-medium">{c.room}</span>
                <span className="text-muted-foreground">{c.owner}</span>
                <span className="text-muted-foreground">{c.network}/{c.quality}{c.battery != null ? ` · 🔋${Math.round(Number(c.battery))}%` : ""}</span>
                <span className="ml-auto text-muted-foreground">{ago(c.last)}</span>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card className="p-4" id="cc-customers">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <div className="text-sm font-semibold">Customers ({users.length})</div>
          <div className="relative ml-auto w-full sm:w-72">
            <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search email or name" className="h-8 pl-8 text-sm" />
          </div>
        </div>
        <div className="max-h-[60vh] space-y-2 overflow-y-auto">
          {users.map((u) => (
            <div key={u.user_id} className="rounded-lg border p-2.5 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{u.email}</span>
                {u.display_name && <span className="text-muted-foreground">({u.display_name})</span>}
                {u.is_admin && <Badge>founder</Badge>}
                <Badge variant={u.plan === "pro" ? "default" : "secondary"}>{u.plan}{u.plan === "pro" && u.plan_provider ? ` · ${u.plan_provider}` : ""}</Badge>
                {!u.confirmed && <Badge variant="outline" className="text-orange-500">unconfirmed</Badge>}
              </div>
              <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-muted-foreground">
                <span>joined {new Date(u.created_at).toLocaleDateString()}</span>
                <span>seen {ago(u.last_seen_at || u.last_sign_in_at)}</span>
                <span>{u.rooms} rooms · {u.recordings} files</span>
                {u.timezone && <span>{u.timezone}</span>}
                {u.language && <span>{u.language}</span>}
                {u.platform && <span>{u.platform}</span>}
                {u.plan === "pro" && u.plan_ends && <span>Pro until {new Date(u.plan_ends).toLocaleDateString()}</span>}
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <Button size="sm" variant="outline" className="h-7 text-xs" disabled={busy === u.user_id} onClick={() => setPro(u, 30)}>+30d Pro</Button>
                <Button size="sm" variant="outline" className="h-7 text-xs" disabled={busy === u.user_id} onClick={() => setPro(u, 365)}>+1y Pro</Button>
                {u.plan === "pro" && <Button size="sm" variant="outline" className="h-7 text-xs text-destructive" disabled={busy === u.user_id} onClick={() => setPro(u, 0)}>Remove Pro</Button>}
                <Button size="sm" variant="ghost" className="h-7 text-xs" asChild><a href={`mailto:${u.email}?subject=BabyCam.io&reply-to=ceo@babycam.io`}>Email</a></Button>
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Card className="p-4">
        <div className="mb-2 text-sm font-semibold">Mission links</div>
        <div className="grid gap-1.5 sm:grid-cols-2">
          {QUICK_LINKS.map((l) => (
            <a key={l.href} href={l.href} target="_blank" rel="noreferrer" className="flex items-center gap-2 rounded-md border px-3 py-2 text-xs hover:bg-muted">
              <ExternalLink className="h-3.5 w-3.5" />{l.label}
            </a>
          ))}
        </div>
      </Card>
    </div>
  );
};

export default CommandCenter;

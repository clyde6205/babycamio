import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import {
  Activity, Bot, Check, CheckCircle2, Globe, Loader2, Mail, MessageSquare, Play, RefreshCw, Search, Trash2, X, XCircle,
} from "lucide-react";

type Json = Record<string, any>;
interface Overview {
  settings: { enabled: boolean; autofix: boolean; instant_alerts: boolean; site_url: string; updated_at: string };
  last_tick: Json | null;
  last_engineer: Json | null;
  last_seo: Json | null;
  probes: { name: string; ok: boolean; status: number | null; at: string; url: string; error: string | null }[];
  languages_ok: number;
  languages_failing: string[];
  uptime_24h: number | null;
  issues: Json[];
  proposals: Json[];
  memory: Json[];
  reports: { id: number; author: string; title: string; body: string; created_at: string }[];
  support_messages: { id: number; kind: string; message: string; context: Json; at: string }[];
}

const rpc = (fn: string, args?: Json) => supabase.rpc(fn as never, (args ?? {}) as never);
const ago = (iso?: string | null) => {
  if (!iso) return "never";
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
};
const SEV: Record<string, string> = {
  critical: "bg-red-600 text-white", error: "bg-red-500/20 text-red-400", warning: "bg-amber-500/20 text-amber-400", info: "bg-sky-500/20 text-sky-400",
};

/** Founder control for the always-on AI Engine 🚂: health, fixes, approvals, instructions, reports. */
const AIEngine = () => {
  const { toast } = useToast();
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [openReport, setOpenReport] = useState<number | null>(null);

  const load = useCallback(async () => {
    const { data: d, error: e } = await rpc("founder_engine_overview");
    if (e) setError(e.message);
    else { setError(null); setData(d as unknown as Overview); }
  }, []);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), 20_000);
    return () => window.clearInterval(timer);
  }, [load]);

  const act = async (key: string, fn: string, args: Json, done: string) => {
    setBusy(key);
    const { error: e } = await rpc(fn, args);
    setBusy(null);
    if (e) toast({ title: "Could not do that", description: e.message, variant: "destructive" });
    else { toast({ title: done }); await load(); }
  };

  if (error) return <Card className="p-6 text-sm text-destructive">AI Engine: {error}</Card>;
  if (!data) return <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin" /></div>;

  const s = data.settings;
  const lastTickAt = data.last_tick?.started_at as string | undefined;
  const alive = s.enabled && lastTickAt && Date.now() - new Date(lastTickAt).getTime() < 11 * 60 * 1000;
  const open = data.issues.filter((i) => i.status === "open");
  const fixed = data.issues.filter((i) => i.status !== "open");
  const waiting = data.proposals.filter((p) => p.status === "proposed");
  const done = data.proposals.filter((p) => p.status !== "proposed");

  return (
    <div className="space-y-4" data-testid="ai-engine">
      {/* Status */}
      <Card className="p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className={`flex h-12 w-12 items-center justify-center rounded-2xl text-2xl ${alive ? "bg-green-500/15" : "bg-red-500/15"}`}>🚂</div>
            <div>
              <h2 className="text-lg font-bold">AI Engine {alive ? <span className="text-green-500">running</span> : <span className="text-red-500">{s.enabled ? "not reporting" : "paused"}</span>}</h2>
              <p className="text-xs text-muted-foreground">
                Last check {ago(lastTickAt)} · every 5 min · uptime 24h {data.uptime_24h ?? "—"}% · AI engineer {data.last_engineer ? ago(data.last_engineer.created_at) : "first run tonight"}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" disabled={!!busy} onClick={() => void act("tick", "founder_engine_run", { _what: "check" }, "Check started — results in about 30 seconds")}>
              {busy === "tick" ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Play className="mr-1 h-4 w-4" />} Check now
            </Button>
            <Button size="sm" variant="outline" disabled={!!busy} onClick={() => void act("seo", "founder_engine_run", { _what: "seo" }, "Sent all pages to search engines")}>
              <Search className="mr-1 h-4 w-4" /> SEO ping
            </Button>
            <Button size="sm" variant="outline" disabled={!!busy} onClick={() => void act("report", "founder_engine_run", { _what: "report" }, "Report emailed to you")}>
              <Mail className="mr-1 h-4 w-4" /> Email report now
            </Button>
            <Button size="icon" variant="ghost" onClick={() => void load()} aria-label="Refresh"><RefreshCw className="h-4 w-4" /></Button>
          </div>
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          {([
            ["enabled", "Engine on", "Checks the app every 5 minutes"],
            ["autofix", "Automatic fixes", "Safe fixes without asking"],
            ["instant_alerts", "Instant alerts", "Email at once for critical problems"],
          ] as const).map(([key, label, hint]) => (
            <label key={key} className="flex items-center justify-between gap-3 rounded-xl border p-3">
              <span><span className="block text-sm font-medium">{label}</span><span className="text-xs text-muted-foreground">{hint}</span></span>
              <Switch
                checked={Boolean(s[key])}
                onCheckedChange={(v) => void act(key, "founder_engine_settings", {
                  _enabled: key === "enabled" ? v : null, _autofix: key === "autofix" ? v : null, _instant_alerts: key === "instant_alerts" ? v : null,
                }, `${label} ${v ? "on" : "off"}`)}
              />
            </label>
          ))}
        </div>
      </Card>

      {/* Needs decision */}
      <Card className="p-4">
        <h3 className="mb-2 flex items-center gap-2 font-semibold"><Bot className="h-4 w-4" /> Needs your decision ({waiting.length})</h3>
        {waiting.length === 0 ? <p className="text-sm text-muted-foreground">Nothing waiting. Minor fixes ship on their own.</p> : (
          <ul className="space-y-2">
            {waiting.map((p) => (
              <li key={p.id} className="rounded-xl border p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium">#{p.id} {p.title}</p>
                    {p.rationale && <p className="mt-1 text-xs text-muted-foreground">{p.rationale}</p>}
                    <p className="mt-1 text-[11px] uppercase tracking-wide text-muted-foreground">{p.kind} · major change</p>
                  </div>
                  <div className="flex gap-2">
                    <Button size="sm" disabled={!!busy} onClick={() => void act(`a${p.id}`, "founder_engine_decide", { _proposal_id: p.id, _decision: "approve" }, "Approved — the AI engineer will build it")}>
                      <Check className="mr-1 h-4 w-4" /> Approve
                    </Button>
                    <Button size="sm" variant="outline" disabled={!!busy} onClick={() => void act(`r${p.id}`, "founder_engine_decide", { _proposal_id: p.id, _decision: "reject" }, "Rejected")}>
                      <X className="mr-1 h-4 w-4" /> No
                    </Button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {/* Live checks */}
      <Card className="p-4">
        <h3 className="mb-2 flex items-center gap-2 font-semibold"><Activity className="h-4 w-4" /> Live checks</h3>
        <div className="grid gap-2 sm:grid-cols-2">
          {data.probes.map((p) => (
            <div key={p.name} className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm">
              <span className="flex min-w-0 items-center gap-2">
                {p.ok ? <CheckCircle2 className="h-4 w-4 shrink-0 text-green-500" /> : <XCircle className="h-4 w-4 shrink-0 text-red-500" />}
                <span className="truncate">{p.name}</span>
              </span>
              <span className="shrink-0 text-xs text-muted-foreground">{p.status ?? p.error ?? "—"} · {ago(p.at)}</span>
            </div>
          ))}
        </div>
        <p className="mt-2 flex items-center gap-1 text-xs text-muted-foreground">
          <Globe className="h-3.5 w-3.5" /> Language pages checked today: {data.languages_ok} working
          {data.languages_failing.length > 0 && <span className="text-red-500"> · failing: {data.languages_failing.join(", ")}</span>}
          {" · "}search engines last pinged {ago(data.last_seo?.started_at)}
        </p>
      </Card>

      {/* Issues */}
      <Card className="p-4">
        <h3 className="mb-2 font-semibold">Open issues ({open.length})</h3>
        {open.length === 0 ? <p className="text-sm text-muted-foreground">All clear.</p> : (
          <ul className="space-y-2">
            {open.map((i) => (
              <li key={i.id} className="flex flex-wrap items-start justify-between gap-2 rounded-xl border p-3 text-sm">
                <div className="min-w-0">
                  <span className={`mr-2 rounded px-1.5 py-0.5 text-[11px] font-semibold uppercase ${SEV[i.severity] || ""}`}>{i.severity}</span>
                  <span className="font-medium">{i.title}</span>{i.count > 1 && <span className="text-muted-foreground"> ×{i.count}</span>}
                  {i.detail && <p className="mt-1 whitespace-pre-wrap break-words text-xs text-muted-foreground">{i.detail}</p>}
                  <p className="mt-1 text-[11px] text-muted-foreground">first seen {ago(i.first_seen)} · last {ago(i.last_seen)}</p>
                </div>
                <div className="flex gap-1">
                  <Button size="sm" variant="outline" onClick={() => void act(`i${i.id}`, "founder_engine_issue", { _issue_id: i.id, _action: "resolve" }, "Marked fixed")}>Fixed</Button>
                  <Button size="sm" variant="ghost" onClick={() => void act(`g${i.id}`, "founder_engine_issue", { _issue_id: i.id, _action: "ignore" }, "Ignored")}>Ignore</Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {/* What the engine did */}
      <Card className="p-4">
        <h3 className="mb-2 font-semibold">Fixed and upgraded automatically</h3>
        {fixed.length + done.length === 0 ? <p className="text-sm text-muted-foreground">Nothing yet — the log fills as the engine works.</p> : (
          <ul className="space-y-1.5 text-sm">
            {done.map((p) => (
              <li key={`p${p.id}`} className="flex gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-green-500" />
                <span><span className="font-medium">{p.title}</span> <span className="text-xs text-muted-foreground">— {p.status}{p.result?.commit ? ` · ${String(p.result.commit).slice(0, 7)}` : ""} · {ago(p.decided_at || p.created_at)}</span></span></li>
            ))}
            {fixed.map((i) => (
              <li key={`i${i.id}`} className="flex gap-2"><CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-green-500" />
                <span><span className="font-medium">{i.title}</span> <span className="text-xs text-muted-foreground">— {i.auto_fix || i.status} · {ago(i.resolved_at || i.last_seen)}</span></span></li>
            ))}
          </ul>
        )}
      </Card>

      {/* Instructions */}
      <Card className="p-4">
        <h3 className="mb-1 font-semibold">Tell the engine</h3>
        <p className="mb-2 text-xs text-muted-foreground">Rules and goals the AI engineer follows on every run (for example “Focus SEO on the Philippines and India”).</p>
        <div className="flex gap-2">
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Write an instruction…" className="min-h-[44px]" />
          <Button disabled={!note.trim() || !!busy} onClick={async () => { await act("note", "founder_engine_instruct", { _text: note.trim(), _kind: "rule" }, "Saved — the engine will follow it"); setNote(""); }}>Save</Button>
        </div>
        <ul className="mt-3 space-y-1.5 text-sm">
          {data.memory.map((m) => (
            <li key={m.id} className="flex items-start justify-between gap-2 rounded-lg border px-3 py-2">
              <span className="min-w-0 break-words">{m.text}</span>
              <Button size="icon" variant="ghost" className="h-8 w-8 shrink-0" aria-label="Remove" onClick={() => void act(`m${m.id}`, "founder_engine_forget", { _memory_id: m.id }, "Removed")}><Trash2 className="h-4 w-4" /></Button>
            </li>
          ))}
        </ul>
      </Card>

      {/* Customer messages */}
      <Card className="p-4">
        <h3 className="mb-2 flex items-center gap-2 font-semibold"><MessageSquare className="h-4 w-4" /> Messages from customers ({data.support_messages.length})</h3>
        {data.support_messages.length === 0 ? <p className="text-sm text-muted-foreground">None yet. Customers write from Help &amp; support; each message is also emailed to you.</p> : (
          <ul className="space-y-2 text-sm">
            {data.support_messages.map((m) => (
              <li key={m.id} className="rounded-lg border px-3 py-2">
                <p className="whitespace-pre-wrap break-words">{m.message}</p>
                <p className="mt-1 text-xs text-muted-foreground">{m.kind === "suggestion" ? "Suggestion" : "Support"} · {m.context?.contact || "no contact given"} · {ago(m.at)}</p>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {/* Reports */}
      <Card className="p-4">
        <h3 className="mb-2 font-semibold">Reports</h3>
        <ul className="space-y-1.5 text-sm">
          {data.reports.map((r) => (
            <li key={r.id} className="rounded-lg border">
              <button className="flex w-full items-center justify-between px-3 py-2 text-left" onClick={() => setOpenReport(openReport === r.id ? null : r.id)}>
                <span>{r.author === "engineer" ? "🛠 " : "🚂 "}{r.title}</span><span className="text-xs text-muted-foreground">{ago(r.created_at)}</span>
              </button>
              {openReport === r.id && <pre className="whitespace-pre-wrap break-words border-t px-3 py-2 font-sans text-xs text-muted-foreground">{r.body}</pre>}
            </li>
          ))}
          {data.reports.length === 0 && <li className="text-muted-foreground">The first daily report arrives at 8:00 Manila time.</li>}
        </ul>
      </Card>
    </div>
  );
};

export default AIEngine;

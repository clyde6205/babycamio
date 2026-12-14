import { useState } from "react";
import { T } from "@/lib/tx";
import { useNavigate } from "react-router-dom";
import ReactMarkdown from "react-markdown";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { ArrowLeft, Loader2, Wrench, LifeBuoy, Send } from "lucide-react";
import { reportProblem } from "@/lib/report-problem";
import { useAppSettings } from "@/hooks/use-app-settings";

const Troubleshoot = () => {
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const [context, setContext] = useState("");
  const [answer, setAnswer] = useState("");
  const [fail, setFail] = useState("");
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState("");
  const [contact, setContact] = useState("");
  const [sent, setSent] = useState(false);
  const [kind, setKind] = useState<"user_report" | "suggestion">("user_report");
  const { config } = useAppSettings();
  const supportEmail = config.support_email || "ceo@babycam.io";

  const sendReport = () => {
    reportProblem(kind, report.trim(), { contact: contact.trim() || undefined, errorText: error.slice(0, 500) || undefined });
    setSent(true);
    setReport("");
  };

  const run = async () => {
    setLoading(true); setAnswer(""); setFail("");
    const { data, error: err } = await supabase.functions.invoke("troubleshoot-error", { body: { error, context } });
    let msg = data?.error as string | undefined;
    if (err && !msg) {
      msg = err.message || "Could not reach the helper. Check your connection and try again.";
    }
    if (msg) setFail(msg); else setAnswer(data?.answer ?? "");
    setLoading(false);
  };

  return (
    <div className="min-h-screen bg-background">
      <header className="flex items-center gap-3 border-b border-border px-4 py-3">
        <Button variant="ghost" size="icon" onClick={() => navigate("/dashboard")} aria-label={T("Back")}><ArrowLeft className="h-5 w-5" /></Button>
        <h1 className="text-lg font-semibold">{T("Help & support")}</h1>
      </header>
      <main className="mx-auto max-w-2xl space-y-4 p-4">
        <p className="text-sm text-muted-foreground">
          Did someone watching your camera see an error? Paste what their screen said and our AI helper will explain why and how to fix it.
        </p>
        <Card className="space-y-3 p-4">
          <label className="text-sm font-medium" htmlFor="err">{T("Error message")}</label>
          <Textarea id="err" rows={7} maxLength={6000} value={error} onChange={(e) => setError(e.target.value)}
            placeholder={T("Paste the error text here…")} />
          <label className="text-sm font-medium" htmlFor="ctx">{T("How did they open the link? (optional)")}</label>
          <Input id="ctx" maxLength={500} value={context} onChange={(e) => setContext(e.target.value)}
            placeholder={T("e.g. tapped it in WhatsApp on a Samsung phone")} />
          <Button className="w-full" disabled={loading || error.trim().length < 3} onClick={run}>
            {loading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Wrench className="mr-2 h-4 w-4" />}
            {loading ? "Checking…" : "Explain & fix"}
          </Button>
        </Card>
        {fail && <Card className="border-destructive p-4 text-sm text-destructive">{fail}</Card>}
        {answer && (
          <Card className="prose prose-sm dark:prose-invert max-w-none p-4">
            <ReactMarkdown>{answer}</ReactMarkdown>
          </Card>
        )}
        <Card className="space-y-3 p-4">
          <div className="flex items-center gap-2 font-medium"><LifeBuoy className="h-4 w-4 text-primary" />{T("Support & suggestions")}</div>
          <p className="text-sm text-muted-foreground">
            Problems, questions and ideas go straight to the founder's inbox. Or email <a className="font-medium underline" href={`mailto:${supportEmail}?subject=BabyCam.io%20support`}>{supportEmail}</a>.
          </p>
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={T("Message type")}>
            {([["user_report", "Problem / question"], ["suggestion", "Suggestion / idea"]] as const).map(([value, label]) => (
              <button key={value} type="button" role="radio" aria-checked={kind === value} onClick={() => setKind(value)}
                className={`h-10 rounded-lg border text-sm font-medium ${kind === value ? "border-primary bg-primary/10 text-primary" : "text-muted-foreground"}`}>
                {label}
              </button>
            ))}
          </div>
          <Textarea rows={4} maxLength={2000} value={report} onChange={(e) => { setReport(e.target.value); setSent(false); }} placeholder={kind === "suggestion" ? "What would make BabyCam better for you?" : "Describe the problem…"} />
          <Input maxLength={200} value={contact} onChange={(e) => setContact(e.target.value)} placeholder={T("Your email or WhatsApp (optional, so we can reply)")} />
          <Button className="w-full" variant="secondary" disabled={report.trim().length < 5} onClick={sendReport}>
            <Send className="mr-2 h-4 w-4" />{kind === "suggestion" ? "Send suggestion" : "Send to support"}
          </Button>
          {sent && <p className="text-sm text-green-600">Thanks — your message was sent to {supportEmail}. We'll get back to you.</p>}
        </Card>
      </main>
    </div>
  );
};

export default Troubleshoot;

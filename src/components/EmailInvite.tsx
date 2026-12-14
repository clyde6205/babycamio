import { useCallback, useEffect, useState } from "react";
import { T } from "@/lib/tx";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { Ban, Loader2, MailCheck, MailX, RefreshCw, Send } from "lucide-react";
import { revokeAccess } from "@/lib/share";

interface Invitation {
  id: string;
  email: string;
  status: "queued" | "sent" | "delivered" | "opened" | "failed";
  expires_at: string;
  created_at: string;
  revoked_at?: string | null;
}

const STATUS_LABEL: Record<Invitation["status"], string> = {
  queued: "Queued",
  sent: "Sent",
  delivered: "Delivered",
  opened: "Opened",
  failed: "Failed",
};

/** Server-sent email invitations with delivery status and resend. Lives inside the share panel. */
const EmailInvite = ({ roomName, roomId: knownRoomId }: { roomName: string; roomId?: string }) => {
  const { toast } = useToast();
  const [roomId, setRoomId] = useState<string | null>(knownRoomId ?? null);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);
  const [resendingId, setResendingId] = useState<string | null>(null);
  const [invites, setInvites] = useState<Invitation[]>([]);

  // Resolve the room id from the room name (share panel only knows the name)
  useEffect(() => {
    if (knownRoomId) { setRoomId(knownRoomId); return; }
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const { data } = await supabase
        .from("rooms")
        .select("id")
        .eq("room_name", roomName)
        .eq("owner_id", user.id)
        .maybeSingle();
      if (data) setRoomId(data.id);
    })();
  }, [roomName, knownRoomId]);

  const load = useCallback(async () => {
    if (!roomId) return;
    const { data } = await supabase
      .from("camera_invitations")
      .select("*")
      .eq("room_id", roomId)
      .order("created_at", { ascending: false })
      .limit(10);
    if (data) setInvites(data as Invitation[]);
  }, [roomId]);

  useEffect(() => { load(); }, [load]);

  const send = async (resend = false, existingEmail?: string, id?: string) => {
    const target = (existingEmail ?? email).trim();
    if (!target || !roomId) return;
    if (id) setResendingId(id); else setSending(true);
    try {
      const { data, error } = await supabase.functions.invoke("send-invitation", {
        body: { room_id: roomId, email: target, resend },
      });
      if (error) throw new Error(error.message);
      if (data?.error) {
        if (data.code === "exists") {
          toast({ title: T("Already invited"), description: T("Use the Resend button next to their email below.") });
        } else {
          throw new Error(data.error);
        }
      } else {
        toast({
          title: data.status === "sent" ? "Invitation emailed" : "Invitation created",
          description:
            data.status === "sent"
              ? `Sent to ${target}. The link expires in 7 days.`
              : `Saved for ${target}. Email sending switches on once the babycam.io email domain is verified — then tap Resend.`,
        });
        if (!resend) setEmail("");
      }
      await load();
    } catch (e: unknown) {
      toast({ title: T("Couldn't send the invitation"), description: e instanceof Error ? e.message : "Unexpected invitation error", variant: "destructive" });
    } finally {
      setSending(false);
      setResendingId(null);
    }
  };

  const revoke = async (inv: Invitation) => {
    setRevokingId(inv.id);
    try {
      const { disconnected } = await revokeAccess("invitation", inv.id);
      toast({
        title: T("Invitation cancelled"),
        description: disconnected > 0 ? `The link is blocked and ${disconnected} viewer(s) were disconnected.` : "The link no longer works.",
      });
      await load();
    } catch (e: unknown) {
      toast({ title: T("Couldn't cancel the invitation"), description: e instanceof Error ? e.message : "Unexpected error", variant: "destructive" });
    } finally {
      setRevokingId(null);
    }
  };

  return (
    <div className="space-y-3 rounded-xl border bg-card p-4">
      <div className="flex items-center gap-2 text-sm font-semibold">
        <MailCheck className="h-4 w-4 text-primary" /> Email invitation
      </div>
      <p className="text-xs text-muted-foreground">
        We email a secure link that expires in 7 days — no email app needed on their phone.
      </p>
      <div className="flex gap-2">
        <Input
          type="email"
          placeholder={T("their@email.com")}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && send()}
        />
        <Button onClick={() => send()} disabled={sending || !email.trim()} className="shrink-0">
          {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="mr-1 h-4 w-4" />}
          Invite
        </Button>
      </div>

      {invites.length > 0 && (
        <ul className="space-y-2 pt-1">
          {invites.map((inv) => {
            const revoked = Boolean(inv.revoked_at);
            const expired = revoked || new Date(inv.expires_at) < new Date();
            return (
              <li key={inv.id} className="flex items-center justify-between gap-2 text-xs">
                <span className="min-w-0 truncate font-medium">{inv.email}</span>
                <span className="flex shrink-0 items-center gap-2">
                  <span
                    className={
                      inv.status === "failed" || expired
                        ? "flex items-center gap-1 text-destructive"
                        : inv.status === "opened"
                          ? "flex items-center gap-1 text-success"
                          : "text-muted-foreground"
                    }
                  >
                    {(inv.status === "failed" || expired) && <MailX className="h-3.5 w-3.5" />}
                    {revoked ? "Cancelled" : expired ? "Expired" : STATUS_LABEL[inv.status] ?? inv.status}
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 text-xs"
                    disabled={resendingId === inv.id}
                    onClick={() => send(true, inv.email, inv.id)}
                  >
                    {resendingId === inv.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="mr-1 h-3.5 w-3.5" />}
                    Resend
                  </Button>
                  {!expired && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2 text-xs text-destructive"
                      disabled={revokingId === inv.id}
                      onClick={() => void revoke(inv)}
                      aria-label={`Cancel invitation for ${inv.email}`}
                    >
                      {revokingId === inv.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Ban className="h-3.5 w-3.5" />}
                    </Button>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};

export default EmailInvite;

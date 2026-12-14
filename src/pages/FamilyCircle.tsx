import { useEffect, useState } from "react";
import { T } from "@/lib/tx";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAutoAuth } from "@/hooks/use-auto-auth";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ArrowLeft, Users, Plus, Copy, Check, Trash2, Loader2, Heart, Mail, Share2 } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { copyText, grantLabel, revokeAccess, shareLink, viewerLink } from "@/lib/share";

interface RoomOption {
  id: string;
  room_name: string;
}

interface SharedViewer {
  id: string;
  shared_with_email: string;
  is_active: boolean;
  access_code: string;
  room_id: string;
  room_name?: string;
}

const FamilyCircle = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const { user, loading: authLoading } = useAutoAuth();
  const [viewers, setViewers] = useState<SharedViewer[]>([]);
  const [rooms, setRooms] = useState<RoomOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState("");
  const [selectedRoom, setSelectedRoom] = useState("");
  const [adding, setAdding] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    if (authLoading || !user) return;
    const load = async () => {
      const [{ data: roomsData }, { data: sharedData }] = await Promise.all([
        supabase.from("rooms").select("*").eq("owner_id", user.id),
        supabase.from("shared_access").select("*").eq("granted_by", user.id).order("created_at", { ascending: false }),
      ]);
      if (roomsData) {
        setRooms(roomsData as RoomOption[]);
        if (roomsData.length > 0) setSelectedRoom((current) => current || roomsData[0].id);
      }
      if (sharedData) {
        const enriched = sharedData.map((share) => ({
          ...share,
          room_name: roomsData?.find((room) => room.id === share.room_id)?.room_name || "Unknown",
        }));
        setViewers(enriched);
      }
      setLoading(false);
    };
    load();
  }, [user, authLoading]);

  const addViewer = async () => {
    if (!selectedRoom || !user) return;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      toast({ title: T("Valid email required"), description: T("Enter the family member's email address."), variant: "destructive" });
      return;
    }
    setAdding(true);
    const normalizedEmail = email.trim().toLowerCase();
    const shareToken = crypto.randomUUID();
    const privateLink = viewerLink(shareToken);
    const { data: created, error } = await supabase.from("shared_access").insert({
      room_id: selectedRoom,
      shared_with_email: normalizedEmail,
      access_code: shareToken,
      granted_by: user.id,
    }).select("id, room_id, shared_with_email, is_active, access_code").single();

    if (error || !created) {
      toast({ title: T("Failed to add"), description: error?.message || "Could not create a private viewer link.", variant: "destructive" });
    } else {
      const room = rooms.find((r) => r.id === selectedRoom);
      setViewers((prev) => [{ ...created, room_name: room?.room_name || "" }, ...prev]);
      setEmail("");
      toast({ title: T("Private viewer link created"), description: T("Share the link with ") + normalizedEmail + ". You can revoke it at any time." });

      const cameraName = (room?.room_name || "my baby camera").replace(/-[a-z0-9]+$/, "").replace(/-/g, " ");
      const opened = await shareLink(
        "BabyCam.io - Private viewer invitation",
        `You're invited to watch "${cameraName}" live on BabyCam.io. Tap the private link — no app or account needed:`,
        privateLink,
      );
      if (!opened && (await copyText(privateLink))) {
        toast({ title: T("Link copied"), description: `Paste it into a message to ${normalizedEmail}.` });
      }
    }
    setAdding(false);
  };

  const removeViewer = async (id: string) => {
    try {
      const { disconnected } = await revokeAccess("share", id);
      setViewers((prev) => prev.map((viewer) => viewer.id === id ? { ...viewer, is_active: false } : viewer));
      toast({
        title: T("Access revoked"),
        description: disconnected > 0 ? `Their live view was closed (${disconnected} device${disconnected === 1 ? "" : "s"}).` : "Their link no longer works.",
      });
    } catch (error: unknown) {
      toast({ title: T("Could not revoke access"), description: error instanceof Error ? error.message : "Unexpected error", variant: "destructive" });
    }
  };

  const copyViewerLink = async (viewer: SharedViewer) => {
    if (await copyText(viewerLink(viewer.access_code))) {
      setCopiedId(viewer.id);
      window.setTimeout(() => setCopiedId(null), 2000);
    } else {
      toast({ title: T("Copy unavailable"), description: T("Copy is unavailable on this device."), variant: "destructive" });
    }
  };

  const FAMILY_ROLES = ["👵 Grandma", "👴 Grandpa", "👩 Aunt", "👨 Uncle", "🧑‍🍼 Nanny", "👫 Friend"];

  return (
    <div className="min-h-[100dvh] bg-background text-foreground">
      <header className="flex items-center gap-3 px-4 py-3 border-b border-border">
        <button onClick={() => navigate("/dashboard")} className="touch-target"><ArrowLeft className="h-5 w-5" /></button>
        <h1 className="text-lg font-bold flex items-center gap-2"><Heart className="h-5 w-5 text-red-400" /> {T("Family Circle")}</h1>
        <span className="ml-auto text-sm text-muted-foreground">{viewers.filter((v) => v.is_active).length} active</span>
      </header>

      <div className="p-4 space-y-4">
        {/* Add Member */}
        <Card className="p-4">
          <h3 className="font-semibold mb-3 flex items-center gap-2">
            <Plus className="h-4 w-4" /> Invite Family Member
          </h3>
          <div className="space-y-3">
            {rooms.length > 0 && (
              <select
                value={selectedRoom}
                onChange={(e) => setSelectedRoom(e.target.value)}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm"
              >
                {rooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.room_name.replace(/-[a-z0-9]+$/, "").replace(/-/g, " ")}
                  </option>
                ))}
              </select>
            )}
            <div className="flex gap-2">
              <Input value={email} onChange={(e) => setEmail(e.target.value)} placeholder={T("grandma@email.com")} type="email" className="flex-1" />
              <Button onClick={addViewer} disabled={adding}>
                {adding ? <Loader2 className="h-4 w-4 animate-spin" /> : <Share2 className="h-4 w-4" />}
              </Button>
            </div>
            <div className="flex flex-wrap gap-2">
              {FAMILY_ROLES.map((role) => (
                <span key={role} className="text-xs rounded-full bg-muted px-2.5 py-1">{role}</span>
              ))}
            </div>
          </div>
        </Card>

        {/* Members List */}
        {loading ? (
          <div className="flex justify-center py-10"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground" /></div>
        ) : viewers.length === 0 ? (
          <div className="text-center py-10">
            <Users className="h-16 w-16 mx-auto text-muted-foreground/30 mb-4" />
            <h2 className="text-lg font-semibold">{T("No family members yet")}</h2>
            <p className="text-sm text-muted-foreground mt-1">{T("Invite grandparents, aunts, uncles, or friends to watch your baby")}</p>
          </div>
        ) : (
          viewers.map((v) => (
            <Card key={v.id} className="p-4">
              <div className="flex items-center justify-between">
                <div>
                  <p className="font-medium flex items-center gap-2">
                    <Mail className="h-4 w-4 text-muted-foreground" /> {grantLabel(v.shared_with_email)}
                  </p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Room: {v.room_name?.replace(/-[a-z0-9]+$/, "").replace(/-/g, " ")} · {v.is_active ? "Private link active" : "Access revoked"}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  {v.is_active && (
                    <>
                      <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => void copyViewerLink(v)} aria-label={T("Copy private viewer link")}>
                        {copiedId === v.id ? <Check className="h-4 w-4 text-green-500" /> : <Copy className="h-4 w-4" />}
                      </Button>
                      <Button size="icon" variant="ghost" className="h-8 w-8 text-destructive" onClick={() => void removeViewer(v.id)} aria-label={T("Revoke viewer access")}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </>
                  )}
                </div>
              </div>
            </Card>
          ))
        )}
      </div>
    </div>
  );
};

export default FamilyCircle;

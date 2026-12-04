import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Activity, Baby, BatteryCharging, Bot, Camera, Cctv, Crosshair, Crown,
  Download, Eye, Film, Gift, Heart, Loader2, LogOut, Moon, Plus, Ruler, Settings,
  Shield, Smartphone, Star, Trash2, UserPlus, Video,
} from "lucide-react";
import { useSubscription } from "@/hooks/use-subscription";
import { useAppSettings } from "@/hooks/use-app-settings";
import { useToast } from "@/hooks/use-toast";
import { useAutoAuth } from "@/hooks/use-auto-auth";
import ShareDialog from "@/components/ShareDialog";
import LanguageSwitcher from "@/components/LanguageSwitcher";
import MultiCameraGrid from "@/components/MultiCameraGrid";
import OnboardingWizard from "@/components/OnboardingWizard";
import CopyrightFooter from "@/components/CopyrightFooter";
import AdBanner from "@/components/AdBanner";
import SponsorVideoPlayer from "@/components/SponsorVideoPlayer";
import InstallBanner from "@/components/InstallBanner";

interface Room {
  id: string;
  room_name: string;
  is_active: boolean;
  room_type: string;
  created_at: string;
}

const roomDisplayName = (roomName: string) =>
  roomName.replace(/-[a-z0-9]+$/i, "").replace(/-/g, " ") || roomName;

const Dashboard = () => {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const { toast } = useToast();
  const { user, loading: authLoading } = useAutoAuth();
  const { config } = useAppSettings();
  const [rooms, setRooms] = useState<Room[]>([]);
  const [sharedRooms, setSharedRooms] = useState<Room[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [newRoomName, setNewRoomName] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [joinCode, setJoinCode] = useState("");
  const { isPro } = useSubscription();
  const [justCreated, setJustCreated] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);

  useEffect(() => {
    if (!localStorage.getItem("babycam_onboarded")) setShowOnboarding(true);
  }, []);

  const fetchRooms = useCallback(async () => {
    if (!user) {
      setRooms([]);
      setSharedRooms([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    const [ownedResult, sharedResult] = await Promise.all([
      supabase.from("rooms")
        .select("id, room_name, is_active, room_type, created_at")
        .eq("owner_id", user.id)
        .order("created_at", { ascending: false }),
      supabase.from("rooms")
        .select("id, room_name, is_active, room_type, created_at")
        .neq("owner_id", user.id)
        .order("created_at", { ascending: false }),
    ]);
    if (ownedResult.error) {
      toast({ title: t("common.error"), description: ownedResult.error.message, variant: "destructive" });
    } else {
      setRooms((ownedResult.data || []) as Room[]);
      setSharedRooms((sharedResult.data || []) as Room[]);
    }
    setLoading(false);
  }, [user, toast, t]);

  useEffect(() => {
    const load = async () => {
      if (!user) {
        await fetchRooms();
        return;
      }
      const { data: roles } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", user.id);
      setIsAdmin(Boolean(roles?.some((r: any) => r.role === "admin")));
      await fetchRooms();
    };
    if (!authLoading) void load();
  }, [user, authLoading, fetchRooms]);

  const createRoom = async () => {
    const label = newRoomName.trim().replace(/\s+/g, " ");
    if (!label) return;
    if (!user) {
      toast({ title: "Sign in required", description: "Create an account before starting a camera.", variant: "destructive" });
      navigate("/login");
      return;
    }

    const roomLimit = Math.max(1, isPro ? config.pro_max_cameras : config.free_max_cameras);
    if (rooms.length >= roomLimit) {
      toast({
        title: isPro ? "Room limit reached" : "Free plan limit reached",
        description: isPro ? `Your plan allows ${roomLimit} rooms.` : "Upgrade to Pro for more camera rooms.",
        variant: "destructive",
      });
      if (!isPro) navigate("/pricing");
      return;
    }

    setCreating(true);
    const slug = label
      .toLowerCase()
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "camera";
    const roomSlug = `${slug}-${crypto.randomUUID().slice(0, 8)}`;

    const { error } = await supabase.from("rooms").insert({
      room_name: roomSlug,
      owner_id: user.id,
      room_type: "baby",
    });
    if (error) {
      toast({ title: t("common.error"), description: error.message, variant: "destructive" });
    } else {
      setNewRoomName("");
      setShowCreate(false);
      setJustCreated(roomSlug);
      await fetchRooms();
      toast({ title: t("dashboard.roomCreated"), description: `"${label}" is ready to use.` });
    }
    setCreating(false);
  };

  const deleteRoom = async (id: string) => {
    if (pendingDelete !== id) {
      setPendingDelete(id);
      window.setTimeout(() => setPendingDelete((current) => (current === id ? null : current)), 4000);
      return;
    }
    setPendingDelete(null);
    const { error } = await supabase.from("rooms").delete().eq("id", id);
    if (error) {
      toast({ title: t("common.error"), description: error.message, variant: "destructive" });
      return;
    }
    setRooms((prev) => prev.filter((r) => r.id !== id));
    toast({ title: t("dashboard.roomDeleted") });
  };



  const handleLogout = async () => {
    await supabase.auth.signOut();
    navigate("/");
  };

  const handleJoinRoom = () => {
    const value = joinCode.trim();
    if (!value) return;
    let roomKey = value;
    try {
      const parsed = new URL(value);
      if (parsed.origin !== "https://babycam.io" && parsed.origin !== "https://www.babycam.io") return;
      const match = parsed.pathname.match(/^\/viewer\/([^/]+)\/?$/);
      if (!match) return;
      roomKey = decodeURIComponent(match[1]);
    } catch {
      // A bare room UUID is also accepted; access codes are not valid viewer credentials.
    }
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(roomKey)) {
      toast({ title: "Invalid viewer link", description: "Paste the full private viewer link or room UUID.", variant: "destructive" });
      return;
    }
    navigate(`/viewer/${encodeURIComponent(roomKey)}`);
  };

  if (authLoading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex min-h-dvh flex-col bg-background">
        <header className="flex items-center justify-between px-5 py-4">
          <div className="flex items-center gap-2">
            <Video className="h-6 w-6 text-primary" />
            <span className="text-lg font-bold">BabyCam.io</span>
          </div>
          <LanguageSwitcher />
        </header>
        <main className="flex flex-1 items-center justify-center px-5 py-10">
          <Card className="w-full max-w-md p-6 text-center">
            <Video className="mx-auto mb-4 h-12 w-12 text-primary" />
            <h1 className="text-2xl font-bold">Sign in to manage cameras</h1>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              Camera ownership, recordings, alerts, and settings require an account. Shared viewers can still use the private link sent by the owner.
            </p>
            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              <Button onClick={() => navigate("/login")} className="touch-target">Sign in</Button>
              <Button variant="outline" onClick={() => navigate("/signup")} className="touch-target">Create account</Button>
            </div>
          </Card>
        </main>
        <CopyrightFooter variant="dark" showLinks={false} />
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-background">
      {showOnboarding && <OnboardingWizard onComplete={() => setShowOnboarding(false)} />}
      <header className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 border-b bg-background/95 px-4 py-3 backdrop-blur-sm sm:px-5">
        <div className="flex min-w-0 items-center gap-2">
          <Video className="h-6 w-6 shrink-0 text-primary" />
          <span className="truncate text-lg font-bold" style={{ fontFamily: "'Space Grotesk', sans-serif" }}>
            Baby<span className="text-primary">Cam</span>.io
          </span>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-1">
          <LanguageSwitcher />
          {!isPro && (
            <Button variant="ghost" size="sm" onClick={() => navigate("/pricing")} className="touch-target text-yellow-500">
              <Crown className="mr-1 h-4 w-4" /> <span className="hidden xs:inline">{t("dashboard.upgrade")}</span><span className="xs:hidden">Pro</span>
            </Button>
          )}
          {isAdmin && (
            <Button size="sm" onClick={() => navigate("/admin")} className="touch-target bg-gradient-to-r from-amber-400 to-orange-500 font-bold text-slate-950 shadow-lg shadow-orange-500/30 hover:opacity-90">
              <Shield className="mr-1 h-4 w-4" /> Admin
            </Button>
          )}
          <Button variant="ghost" size="icon" onClick={() => navigate("/settings")} className="touch-target" title={t("settings.title")}>
            <Settings className="h-4 w-4" />
          </Button>
          <Button variant="ghost" size="icon" onClick={handleLogout} className="touch-target" title="Sign out">
            <LogOut className="h-4 w-4" />
          </Button>
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-4 pb-28 pt-5 animate-in fade-in duration-300 sm:px-5">
        <div className="mb-5 flex items-end justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-2xl font-bold">{t("dashboard.myRooms")}</h1>
            <p className="text-sm text-muted-foreground">{t("flow.dashboardHint")}</p>
          </div>
          {rooms.length > 0 && (
            <Button size="sm" onClick={() => setShowCreate((value) => !value)} className="touch-target shrink-0" data-testid="new-camera">
              <Plus className="mr-1 h-4 w-4" /> {t("dashboard.newRoom")}
            </Button>
          )}
        </div>

        {!loading && (showCreate || rooms.length === 0) && (
          <Card className="mb-5 space-y-4 p-4 animate-in fade-in slide-in-from-top-2 duration-200" data-testid="create-camera">
            {rooms.length === 0 && (
              <div className="space-y-3">
                <h2 className="text-lg font-semibold">{t("flow.firstTitle")}</h2>
                <ol className="space-y-2 text-sm text-muted-foreground">
                  {[t("flow.step1"), t("flow.step2"), t("flow.step3")].map((step, index) => (
                    <li key={index} className="flex gap-3">
                      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground">{index + 1}</span>
                      <span className="pt-0.5">{step}</span>
                    </li>
                  ))}
                </ol>
              </div>
            )}
            <div className="space-y-2">
              <label htmlFor="new-camera-name" className="text-sm font-medium">{t("flow.nameLabel")}</label>
              <div className="flex gap-2">
                <Input
                  id="new-camera-name"
                  value={newRoomName}
                  onChange={(e) => setNewRoomName(e.target.value)}
                  placeholder={t("dashboard.roomPlaceholder")}
                  className="touch-target"
                  onKeyDown={(e) => e.key === "Enter" && createRoom()}
                />
                <Button onClick={createRoom} disabled={creating || !newRoomName.trim()} className="touch-target shrink-0" data-testid="create-camera-submit">
                  {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : t("flow.createCamera")}
                </Button>
              </div>
            </div>
          </Card>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-muted-foreground" /></div>
        ) : (
          <div className="space-y-3">
            {rooms.map((room) => (
              <Card
                key={room.id}
                data-testid="room-card"
                className={`p-4 transition-shadow ${justCreated === room.room_name ? "ring-2 ring-primary animate-in fade-in zoom-in-95 duration-300" : ""}`}
              >
                <div className="mb-3 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="truncate text-base font-semibold capitalize">{roomDisplayName(room.room_name)}</h3>
                    <span className={`mt-1 inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ${room.is_active ? "bg-green-500/15 text-green-500" : "bg-muted text-muted-foreground"}`}>
                      <span className={`h-1.5 w-1.5 rounded-full ${room.is_active ? "bg-green-500" : "bg-muted-foreground"}`} />
                      {room.is_active ? t("dashboard.live") : t("dashboard.offline")}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => void deleteRoom(room.id)}
                    className={`flex h-9 shrink-0 items-center gap-1 rounded-lg px-2 text-xs ${pendingDelete === room.id ? "bg-destructive text-destructive-foreground" : "text-muted-foreground hover:text-destructive"}`}
                    aria-label="Delete room"
                  >
                    <Trash2 className="h-4 w-4" />
                    {pendingDelete === room.id && t("flow.tapAgainToDelete")}
                  </button>
                </div>
                {justCreated === room.room_name && (
                  <p className="mb-3 rounded-lg bg-primary/10 px-3 py-2 text-xs text-primary">{t("flow.nextTip")}</p>
                )}
                <div className="grid grid-cols-3 gap-2">
                  <Button size="sm" className="touch-target h-auto flex-col gap-1 py-2.5" onClick={() => navigate(`/camera/${room.room_name}`)} data-testid="start-camera">
                    <Camera className="h-5 w-5" /> <span className="text-xs">{t("flow.useAsCamera")}</span>
                  </Button>
                  <Button size="sm" variant="secondary" className="touch-target h-auto flex-col gap-1 py-2.5" onClick={() => navigate(`/viewer/${room.id}`)}>
                    <Eye className="h-5 w-5" /> <span className="text-xs">{t("dashboard.watch")}</span>
                  </Button>
                  <ShareDialog roomId={room.id} roomName={room.room_name} userId={user.id} className="h-auto flex-col gap-1 py-2.5 [&>svg]:mr-0 [&>svg]:h-5 [&>svg]:w-5" />
                </div>
              </Card>
            ))}
          </div>
        )}

        {sharedRooms.length > 0 && (
          <section className="mt-8 space-y-3" aria-labelledby="shared-rooms-heading">
            <div>
              <h2 id="shared-rooms-heading" className="text-lg font-bold">{t("flow.sharedWithMe")}</h2>
              <p className="text-xs text-muted-foreground">{t("flow.sharedWithMeHint")}</p>
            </div>
            {sharedRooms.map((room) => (
              <Card key={room.id} className="flex items-center justify-between gap-3 p-4">
                <div className="min-w-0">
                  <h3 className="truncate font-semibold capitalize">{roomDisplayName(room.room_name)}</h3>
                  <p className="text-xs text-muted-foreground">{room.is_active ? t("dashboard.live") : t("dashboard.offline")}</p>
                </div>
                <Button className="touch-target shrink-0" onClick={() => navigate(`/viewer/${room.id}`)}>
                  <Eye className="mr-1 h-4 w-4" /> {t("dashboard.watch")}
                </Button>
              </Card>
            ))}
          </section>
        )}

        <Card className="mt-6 p-4">
          <p className="mb-2 text-sm font-medium">{t("flow.gotLink")}</p>
          <div className="flex gap-2">
            <Input
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value)}
              placeholder={t("flow.pasteLink")}
              className="touch-target"
              onKeyDown={(e) => e.key === "Enter" && handleJoinRoom()}
            />
            <Button onClick={handleJoinRoom} variant="secondary" className="touch-target shrink-0">
              <Eye className="mr-1 h-4 w-4" /> {t("dashboard.watch")}
            </Button>
          </div>
        </Card>

        <MultiCameraGrid rooms={rooms} />

        <div className="mb-3 mt-8">
          <h2 className="text-lg font-bold">{t("dashboard.handyTools")}</h2>
        </div>
        {(() => {
          const tools: [string, typeof Film, string, string][] = [
            ["/recordings", Film, t("flow.recordings"), "text-primary"],
            ["/sleep", Moon, t("flow.sleep"), "text-indigo-400"],
            ["/family", Heart, t("flow.family"), "text-red-400"],
            ["/troubleshoot", Activity, t("flow.help"), "text-destructive"],
            ["/care-log", Baby, "Care Log", "text-blue-400"],
            ["/milestones", Star, "Milestones", "text-yellow-400"],
            ["/caregiver", UserPlus, "Caregiver", "text-purple-400"],
            ["/referral", Gift, "Refer", "text-yellow-400"],
            ["/ai", Bot, t("dashboard.aiAssistant"), "text-primary"],
            ["/tools/measure", Ruler, t("dashboard.measure"), "text-primary"],
            ["/tools/level", Crosshair, t("dashboard.level"), "text-primary"],
            ["/settings", BatteryCharging, "Battery", "text-green-400"],
            ["/install", Download, t("flow.installShare"), "text-primary"],
            ["/diagnostics", Activity, "Diagnostics", "text-primary"],
            ["/external-cameras", Cctv, "CCTV", "text-primary"],
          ];
          const tile = ([path, Icon, label, tone]: (typeof tools)[number]) => (
            <button key={path} className="flex min-h-20 flex-col items-center justify-center gap-2 rounded-xl border bg-card p-3 text-card-foreground transition-colors hover:bg-muted/50 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" onClick={() => navigate(path)}>
              <Icon className={`h-6 w-6 ${tone}`} />
              <span className="text-center text-xs font-medium leading-4">{label}</span>
            </button>
          );
          return (
            <>
              <div className="grid grid-cols-4 gap-2">{tools.slice(0, 4).map(tile)}</div>
              <details className="group mt-2">
                <summary className="flex cursor-pointer list-none items-center justify-center gap-1 rounded-lg py-2 text-sm text-muted-foreground hover:text-foreground">
                  {t("flow.moreTools")} <Smartphone className="h-3.5 w-3.5 transition-transform group-open:rotate-90" />
                </summary>
                <div className="grid grid-cols-3 gap-2 pt-1 min-[430px]:grid-cols-4">{tools.slice(4).map(tile)}</div>
              </details>
            </>
          );
        })()}

        <SponsorVideoPlayer placement="dashboard" className="mt-6" />
      </main>

      <InstallBanner />
      <AdBanner />
      <CopyrightFooter variant="dark" showLinks={false} />
    </div>
  );
};

export default Dashboard;

import { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Baby, Video, AlertTriangle, Loader2 } from "lucide-react";

type State =
  | { kind: "loading" }
  | { kind: "valid"; roomId: string; roomName: string }
  | { kind: "expired" }
  | { kind: "invalid" };

const displayRoomName = (roomName: string) =>
  roomName.replace(/-[a-z0-9]+$/i, "").replace(/-/g, " ") || roomName;

/** Public landing page for emailed camera invitations: /invite-camera/:token */
const InviteCamera = () => {
  const { token } = useParams<{ token: string }>();
  const { t } = useTranslation();
  const [state, setState] = useState<State>({ kind: "loading" });

  useEffect(() => {
    if (!token) {
      setState({ kind: "invalid" });
      return;
    }

    (async () => {
      const { data, error } = await (supabase as any).rpc("validate_invitation", { _token: token });
      if (error || !data || data.length === 0) {
        setState({ kind: "invalid" });
        return;
      }
      const row = data[0] as { room_id?: string; room_name: string; expired: boolean };
      if (row.expired || !row.room_id) {
        setState({ kind: row.expired ? "expired" : "invalid" });
        return;
      }
      setState({ kind: "valid", roomId: row.room_id, roomName: row.room_name });
    })();
  }, [token]);

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-background px-6 text-center">
      <div className="flex items-center gap-2 text-primary">
        <Baby className="h-8 w-8" />
        <span className="text-2xl font-bold">BabyCam.io</span>
      </div>

      {state.kind === "loading" && (
        <div className="mt-10 flex items-center gap-2 text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin" /> {t("invite.checking")}
        </div>
      )}

      {state.kind === "valid" && (
        <div className="mt-10 w-full max-w-sm space-y-6 rounded-2xl border bg-card p-8">
          <Video className="mx-auto h-12 w-12 text-primary" />
          <h1 className="text-xl font-bold capitalize">{t("invite.title", { name: displayRoomName(state.roomName) })}</h1>
          <p className="text-sm leading-6 text-muted-foreground">
            {t("invite.body")}
          </p>
          <Button asChild size="lg" className="touch-target w-full">
            <Link to={`/viewer/${encodeURIComponent(token || "")}`}>{t("invite.watch")}</Link>
          </Button>
        </div>
      )}

      {state.kind === "expired" && (
        <div className="mt-10 w-full max-w-sm space-y-4 rounded-2xl border bg-card p-8">
          <AlertTriangle className="mx-auto h-10 w-10 text-destructive" />
          <h1 className="text-xl font-bold">{t("invite.expiredTitle")}</h1>
          <p className="text-sm leading-6 text-muted-foreground">
            {t("invite.expiredBody")}
          </p>
        </div>
      )}

      {state.kind === "invalid" && (
        <div className="mt-10 w-full max-w-sm space-y-4 rounded-2xl border bg-card p-8">
          <AlertTriangle className="mx-auto h-10 w-10 text-destructive" />
          <h1 className="text-xl font-bold">{t("invite.invalidTitle")}</h1>
          <p className="text-sm leading-6 text-muted-foreground">
            {t("invite.invalidBody")}
          </p>
        </div>
      )}

      <p className="mt-8 text-xs text-muted-foreground">{t("invite.footer")}</p>
    </div>
  );
};

export default InviteCamera;

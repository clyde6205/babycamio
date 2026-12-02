// Revokes a viewer link / family share / email invitation AND disconnects
// anyone currently watching through it. Before this existed, revoking only
// blocked *new* tokens, so a family member already watching kept the stream.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const base64Url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const b64Text = (value: string) => base64Url(new TextEncoder().encode(value));

async function adminToken(apiKey: string, apiSecret: string, roomName: string) {
  const now = Math.floor(Date.now() / 1000);
  const header = b64Text(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = b64Text(JSON.stringify({
    iss: apiKey, sub: "babycam-revoker", nbf: now - 5, exp: now + 60,
    video: { room: roomName, roomAdmin: true, roomList: true },
  }));
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(apiSecret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${header}.${payload}`));
  return `${header}.${payload}.${base64Url(new Uint8Array(sig))}`;
}

/** Removes every participant whose identity starts with `prefix`. Returns how many were removed. */
async function kickParticipants(roomName: string, prefix: string): Promise<number> {
  const apiKey = Deno.env.get("LIVEKIT_API_KEY");
  const apiSecret = Deno.env.get("LIVEKIT_API_SECRET");
  const livekitUrl = Deno.env.get("LIVEKIT_URL");
  if (!apiKey || !apiSecret || !livekitUrl) return 0;

  const host = livekitUrl.replace(/^wss:/, "https:").replace(/^ws:/, "http:").replace(/\/+$/, "");
  const token = await adminToken(apiKey, apiSecret, roomName);
  const call = (method: string, body: unknown) =>
    fetch(`${host}/twirp/livekit.RoomService/${method}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

  const listed = await call("ListParticipants", { room: roomName });
  if (!listed.ok) return 0; // room not live right now → nobody to remove
  const { participants = [] } = await listed.json().catch(() => ({ participants: [] }));
  let removed = 0;
  for (const participant of participants as Array<{ identity: string }>) {
    if (participant.identity?.startsWith(prefix)) {
      const response = await call("RemoveParticipant", { room: roomName, identity: participant.identity });
      if (response.ok) removed += 1;
    }
  }
  return removed;
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const authHeader = req.headers.get("Authorization") ?? "";
    if (!authHeader.startsWith("Bearer ")) return json({ error: "Sign in required" }, 401);

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const admin = createClient(supabaseUrl, serviceKey);
    const { data: { user }, error: authError } = await admin.auth.getUser(authHeader.slice(7));
    if (authError || !user) return json({ error: "Sign in required" }, 401);

    const body = await req.json().catch(() => ({}));
    const kind = body.kind === "invitation" ? "invitation" : "share";
    const id = String(body.id ?? "");
    if (!UUID_PATTERN.test(id)) return json({ error: "A valid share id is required" }, 400);

    let roomId: string;
    let prefix: string;

    if (kind === "share") {
      const { data: grant } = await admin
        .from("shared_access").select("id, room_id, granted_by").eq("id", id).maybeSingle();
      if (!grant || grant.granted_by !== user.id) return json({ error: "Share not found" }, 404);
      const { error } = await admin
        .from("shared_access").update({ is_active: false }).eq("id", id).eq("is_active", true);
      if (error) throw error;
      roomId = grant.room_id;
      prefix = `g_${grant.id}_`;
    } else {
      const { data: invitation } = await admin
        .from("camera_invitations").select("id, room_id, owner_id").eq("id", id).maybeSingle();
      if (!invitation || invitation.owner_id !== user.id) return json({ error: "Invitation not found" }, 404);
      const { error } = await admin
        .from("camera_invitations").update({ revoked_at: new Date().toISOString() }).eq("id", id);
      if (error) throw error;
      roomId = invitation.room_id;
      prefix = `i_${invitation.id}_`;
    }

    const { data: room } = await admin.from("rooms").select("room_name, owner_id").eq("id", roomId).maybeSingle();
    if (!room || room.owner_id !== user.id) return json({ error: "Room not found" }, 404);

    let disconnected = 0;
    try {
      disconnected = await kickParticipants(room.room_name, prefix);
    } catch (error) {
      // Access is already revoked in the database; a LiveKit hiccup only delays the kick
      // until the viewer's short-lived token is next checked.
      console.error("[RevokeShare] LiveKit removal failed:", error);
    }

    return json({ revoked: true, disconnected });
  } catch (error) {
    console.error("[RevokeShare] Error:", error);
    return json({ error: "Could not revoke access" }, 500);
  }
});

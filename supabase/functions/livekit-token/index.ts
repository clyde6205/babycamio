import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
  "Access-Control-Max-Age": "86400",
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
// Short-lived: a revoked viewer cannot rejoin once this expires, and the
// revoke-share function removes them from the live room immediately.
const TOKEN_TTL_SECONDS = 15 * 60;

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

const cleanText = (value: unknown, maxLength: number) =>
  Array.from(String(value ?? ""))
    .filter((character) => {
      const code = character.charCodeAt(0);
      return code > 31 && code !== 127;
    })
    .join("")
    .trim()
    .slice(0, maxLength);

const base64Url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

const base64UrlText = (value: string) => base64Url(new TextEncoder().encode(value));

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const body = await req.json().catch(() => ({}));
    const roomKey = cleanText(body.roomName, 200);
    const participantName = cleanText(body.participantName, 80) || "Viewer";
    const isPublisher = body.isPublisher === true;

    if (!roomKey) return json({ error: "A room identifier is required" }, 400);

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !supabaseKey) return json({ error: "Token service is not configured" }, 503);

    const supabase = createClient(supabaseUrl, supabaseKey);

    let userId: string | null = null;
    let userEmail: string | null = null;
    const authHeader = req.headers.get("Authorization");
    if (authHeader?.startsWith("Bearer ")) {
      const token = authHeader.slice(7);
      const { data: { user }, error: authError } = await supabase.auth.getUser(token);
      if (!authError && user) {
        userId = user.id;
        userEmail = user.email?.toLowerCase() ?? null;
      }
    }

    let room: { id: string; room_name: string; owner_id: string } | null = null;
    // Identity prefix ties a viewer connection to the grant that admitted it,
    // so revoking that grant can find and remove the participant.
    let grantTag: string | null = null;

    if (isPublisher) {
      const { data, error } = await supabase
        .from("rooms")
        .select("id, room_name, owner_id")
        .eq("room_name", roomKey)
        .maybeSingle();
      if (error || !data) return json({ error: "Camera room not found" }, 404);
      if (!userId || data.owner_id !== userId) return json({ error: "Only the room owner can broadcast" }, 403);
      room = data;
    } else if (UUID_PATTERN.test(roomKey)) {
      // UUID-shaped viewer links are per-invitation share tokens, not room IDs.
      // Revoking the shared_access row immediately prevents future token issuance.
      const { data: shareGrant } = await supabase
        .from("shared_access")
        .select("id, room_id")
        .eq("access_code", roomKey)
        .eq("is_active", true)
        .maybeSingle();

      if (shareGrant?.room_id) {
        const { data, error } = await supabase
          .from("rooms")
          .select("id, room_name, owner_id")
          .eq("id", shareGrant.room_id)
          .maybeSingle();
        if (error || !data) return json({ error: "Viewer link is invalid" }, 404);
        room = data;
        grantTag = `g_${shareGrant.id}`;
      } else {
        // Room UUIDs remain usable by the owner and authenticated family members
        // with an active grant; anonymous users must use an invitation token.
        const { data, error } = await supabase
          .from("rooms")
          .select("id, room_name, owner_id")
          .eq("id", roomKey)
          .maybeSingle();
        if (error || !data) return json({ error: "Viewer link is invalid" }, 404);
        const isOwner = userId === data.owner_id;
        const { data: sharedAccess } = userEmail
          ? await supabase
              .from("shared_access")
              .select("id")
              .eq("room_id", data.id)
              .eq("shared_with_email", userEmail)
              .eq("is_active", true)
              .limit(1)
          : { data: null };
        if (!isOwner && !sharedAccess?.length) return json({ error: "Viewer link is invalid or has been revoked" }, 403);
        room = data;
        if (!isOwner && sharedAccess?.length) grantTag = `g_${sharedAccess[0].id}`;
      }
    } else if (/^[0-9a-f]{48}$/i.test(roomKey)) {
      // Email invitations use high-entropy 48-character tokens. Validate expiry
      // again here; the landing-page RPC is not an authorization boundary.
      const { data: invitation, error: invitationError } = await supabase
        .from("camera_invitations")
        .select("id, room_id")
        .eq("token", roomKey)
        .is("revoked_at", null)
        .gt("expires_at", new Date().toISOString())
        .maybeSingle();
      if (invitationError || !invitation) return json({ error: "Invitation is invalid or has expired" }, 403);
      const { data, error } = await supabase
        .from("rooms")
        .select("id, room_name, owner_id")
        .eq("id", invitation.room_id)
        .maybeSingle();
      if (error || !data) return json({ error: "Camera room not found" }, 404);
      room = data;
      grantTag = `i_${invitation.id}`;
    } else if (userId) {
      const { data, error } = await supabase
        .from("rooms")
        .select("id, room_name, owner_id")
        .eq("room_name", roomKey)
        .maybeSingle();
      if (error || !data) return json({ error: "Camera room not found" }, 404);

      const isOwner = data.owner_id === userId;
      const { data: sharedAccess } = userEmail
        ? await supabase
            .from("shared_access")
            .select("id")
            .eq("room_id", data.id)
            .eq("shared_with_email", userEmail)
            .eq("is_active", true)
            .limit(1)
        : { data: null };

      if (!isOwner && !sharedAccess?.length) return json({ error: "You do not have access to this camera" }, 403);
      room = data;
      if (!isOwner && sharedAccess?.length) grantTag = `g_${sharedAccess[0].id}`;
    } else {
      return json({ error: "Use a current viewer link from the camera owner" }, 403);
    }

    // Free trial: once the camera owner's trial has ended without Pro, live video stops for them and their viewers.
    const { data: access } = await supabase.rpc("access_status", { _user_id: room!.owner_id });
    if ((access as any)?.locked) {
      return json({
        error: isPublisher
          ? "Your free trial has ended. Upgrade to Pro to keep using BabyCam.io."
          : "This camera's owner needs to upgrade to BabyCam Pro to keep sharing live video.",
        code: "trial_ended",
      }, 403);
    }

    // Function secrets first; otherwise the keys stored in Supabase Vault (read by the service role only).
    let apiKey = Deno.env.get("LIVEKIT_API_KEY");
    let apiSecret = Deno.env.get("LIVEKIT_API_SECRET");
    let livekitUrl = Deno.env.get("LIVEKIT_URL");
    if (!apiKey || !apiSecret || !livekitUrl) {
      const { data: cfg } = await supabase.rpc("livekit_config");
      apiKey = apiKey || (cfg as any)?.key || undefined;
      apiSecret = apiSecret || (cfg as any)?.secret || undefined;
      livekitUrl = livekitUrl || (cfg as any)?.url || undefined;
    }
    if (!apiKey || !apiSecret || !livekitUrl) {
      return json({
        error: "LiveKit is not configured",
        message: "Set LIVEKIT_API_KEY, LIVEKIT_API_SECRET, and LIVEKIT_URL as function secrets.",
      }, 503);
    }

    const header = base64UrlText(JSON.stringify({ alg: "HS256", typ: "JWT" }));
    const now = Math.floor(Date.now() / 1000);
    const identity = isPublisher
      ? userId!
      : grantTag
        ? `${grantTag}_${crypto.randomUUID().slice(0, 8)}`
        : userId ?? `viewer-${crypto.randomUUID()}`;
    const payload = {
      iss: apiKey,
      sub: identity,
      name: participantName,
      nbf: now - 5,
      exp: now + TOKEN_TTL_SECONDS,
      jti: crypto.randomUUID(),
      video: {
        room: room.room_name,
        roomJoin: true,
        // Viewers need microphone publishing for talkback. Source restriction is
        // what prevents them from publishing camera or screen tracks.
        canPublish: true,
        canSubscribe: true,
        // Viewer clients must never publish control/alert data. Talkback only needs
        // microphone media publishing, not LiveKit data packets.
        canPublishData: isPublisher,
        ...(isPublisher ? {} : { canPublishSources: ["microphone"] }),
      },
    };

    const payloadB64 = base64UrlText(JSON.stringify(payload));
    const key = await crypto.subtle.importKey(
      "raw",
      new TextEncoder().encode(apiSecret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );
    const signature = await crypto.subtle.sign(
      "HMAC",
      key,
      new TextEncoder().encode(`${header}.${payloadB64}`),
    );

    return json({
      token: `${header}.${payloadB64}.${base64Url(new Uint8Array(signature))}`,
      url: livekitUrl,
      roomName: room.room_name,
      roomId: room.id,
      expiresIn: TOKEN_TTL_SECONDS,
    });
  } catch (err) {
    console.error("[LiveKitToken] Error:", err);
    return json({ error: "Unable to create a stream token" }, 500);
  }
});

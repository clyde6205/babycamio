-- BabyCam room, invitation, and camera-access security migrations.


-- Source migration: 20260222113628_abf10f2e-2228-44ba-95e1-e2169ac3a334.sql
-- ============================================================
-- FIX #1: Replace overly permissive SELECT policies with owner-scoped ones
-- ============================================================

-- ROOMS: Drop public SELECT, replace with owner + shared access
DROP POLICY IF EXISTS "Anyone can view all rooms" ON public.rooms;
CREATE POLICY "Users can view own rooms"
  ON public.rooms FOR SELECT
  TO authenticated
  USING (
    auth.uid() = owner_id
    OR EXISTS (
      SELECT 1 FROM shared_access sa
      WHERE sa.room_id = rooms.id
        AND sa.is_active = true
        AND sa.shared_with_email = (auth.jwt() ->> 'email')
    )
  );
-- RECORDINGS: Drop public SELECT, replace with owner-only
DROP POLICY IF EXISTS "Anyone can view recordings" ON public.recordings;
CREATE POLICY "Users can view own recordings"
  ON public.recordings FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);
-- SLEEP_EVENTS: Drop public SELECT, replace with owner-only
DROP POLICY IF EXISTS "Anyone can view sleep events" ON public.sleep_events;
CREATE POLICY "Users can view own sleep events"
  ON public.sleep_events FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);
-- USER_CAMERA_SETTINGS: Drop public SELECT, replace with owner-only
DROP POLICY IF EXISTS "Anyone can view camera settings" ON public.user_camera_settings;
CREATE POLICY "Users can view own camera settings"
  ON public.user_camera_settings FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);
-- PROFILES: Drop public SELECT, replace with authenticated owner-only
DROP POLICY IF EXISTS "Anyone can view profiles" ON public.profiles;
CREATE POLICY "Users can view own profile"
  ON public.profiles FOR SELECT
  TO authenticated
  USING (auth.uid() = user_id);

-- Source migration: 20260222120242_244e3182-a6da-4f19-b227-647a09addfcd.sql
ALTER TABLE public.subscriptions DROP CONSTRAINT subscriptions_payment_provider_check;
ALTER TABLE public.subscriptions ADD CONSTRAINT subscriptions_payment_provider_check CHECK (payment_provider = ANY (ARRAY['stripe'::text, 'paypal'::text, 'paymongo'::text, 'mpesa'::text, 'referral'::text]));

-- Source migration: 20260222123203_2b83f58e-89b3-4e9c-89f8-a61a6ba54041.sql
-- Table for storing external camera connections (CCTV, IP cameras)
CREATE TABLE public.external_cameras (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL,
  name TEXT NOT NULL,
  stream_url TEXT NOT NULL,
  protocol TEXT NOT NULL DEFAULT 'mjpeg',
  thumbnail_url TEXT,
  is_active BOOLEAN NOT NULL DEFAULT true,
  notes TEXT,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);
-- Add check for protocol values
ALTER TABLE public.external_cameras
  ADD CONSTRAINT external_cameras_protocol_check
  CHECK (protocol IN ('mjpeg', 'hls', 'http', 'rtsp'));
-- Enable RLS
ALTER TABLE public.external_cameras ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users can view own external cameras"
  ON public.external_cameras FOR SELECT
  USING (auth.uid() = user_id);
CREATE POLICY "Users can insert own external cameras"
  ON public.external_cameras FOR INSERT
  WITH CHECK (auth.uid() = user_id);
CREATE POLICY "Users can update own external cameras"
  ON public.external_cameras FOR UPDATE
  USING (auth.uid() = user_id);
CREATE POLICY "Users can delete own external cameras"
  ON public.external_cameras FOR DELETE
  USING (auth.uid() = user_id);
-- Auto-update timestamp
CREATE TRIGGER update_external_cameras_updated_at
  BEFORE UPDATE ON public.external_cameras
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- Source migration: 20260222123919_060494ff-d1d4-4bff-a502-30505fdcee82.sql
-- Add room_id to link external cameras to the rooms system for sharing/grid
ALTER TABLE public.external_cameras
  ADD COLUMN room_id UUID REFERENCES public.rooms(id) ON DELETE SET NULL;
-- Index for quick lookups
CREATE INDEX idx_external_cameras_room_id ON public.external_cameras(room_id);
CREATE INDEX idx_external_cameras_user_id ON public.external_cameras(user_id);

-- Source migration: 20260222134528_98ceb87e-922d-492c-92fc-74f290f78392.sql
ALTER TABLE public.rooms DROP CONSTRAINT rooms_room_type_check;
ALTER TABLE public.rooms ADD CONSTRAINT rooms_room_type_check CHECK (room_type = ANY (ARRAY['baby'::text, 'home'::text, 'security'::text, 'cctv'::text]));

-- Source migration: 20260222152447_3ebae7a4-23c5-4b2d-9317-d029f1bd1c79.sql
-- Allow any authenticated user to read camera heartbeats (for worldwide viewing)
DROP POLICY IF EXISTS "Viewers can read heartbeats via shared access" ON public.camera_heartbeats;
CREATE POLICY "Any authenticated user can read heartbeats"
ON public.camera_heartbeats
FOR SELECT
TO authenticated
USING (true);

-- Source migration: 20260403101048_6ba75d0e-f92b-4797-9877-99610a032034.sql
-- Drop the overly permissive SELECT policy on camera_heartbeats
DROP POLICY IF EXISTS "Any authenticated user can read heartbeats" ON public.camera_heartbeats;
-- Replace with a scoped policy: users can read their own heartbeats
-- AND viewers can read heartbeats for rooms they're watching (via rooms table or shared_access)
CREATE POLICY "Users can read own or shared heartbeats" ON public.camera_heartbeats
FOR SELECT TO authenticated
USING (
  user_id = auth.uid()
  OR room_name IN (
    SELECT room_name FROM public.rooms WHERE owner_id = auth.uid()
  )
  OR room_name IN (
    SELECT r.room_name FROM public.shared_access sa
    JOIN public.rooms r ON r.id = sa.room_id
    WHERE sa.shared_with_email = (SELECT email FROM public.auth_users AS users WHERE id = auth.uid())
    AND sa.is_active = true
  )
);
-- Also allow anyone (including anonymous viewers) to read heartbeats by room_name
-- since viewers need camera health status and they may not be authenticated
CREATE POLICY "Anyone can read heartbeats by room name" ON public.camera_heartbeats
FOR SELECT TO anon
USING (true);

-- Source migration: 20260929150032_ae973c94-eb86-4a2a-99b4-2fadd33c3309.sql
DROP POLICY IF EXISTS "System can update own subscription" ON public.subscriptions;
DROP POLICY IF EXISTS "System can insert subscriptions" ON public.subscriptions;
INSERT INTO public.app_settings (setting_key, setting_value) VALUES
('ads', '{"enabled":true,"banner_enabled":true,"interstitial_enabled":false,"test_mode":true,"banner_unit_id":"ca-app-pub-3940256099942544/6300978111","interstitial_unit_id":"ca-app-pub-3940256099942544/1033173712","interstitial_every_n_views":5,"banner_position":"bottom"}'::jsonb),
('app_config', '{"maintenance_mode":false,"maintenance_message":"BabyCam.io is getting an upgrade. Back shortly.","announcement":"","announcement_level":"info","signups_enabled":true,"free_max_cameras":1,"pro_max_cameras":10,"min_app_version":""}'::jsonb)
ON CONFLICT (setting_key) DO NOTHING;

-- Source migration: 20260930030832_9021ad3d-3947-4e2f-9c8b-75f87617e23f.sql
CREATE TABLE public.sponsor_videos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  sponsor_name text NOT NULL DEFAULT '',
  click_url text,
  storage_path text NOT NULL,
  resolution text NOT NULL DEFAULT 'auto',
  placement text NOT NULL DEFAULT 'dashboard',
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.sponsor_videos TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.sponsor_videos TO authenticated;
GRANT ALL ON public.sponsor_videos TO service_role;
ALTER TABLE public.sponsor_videos ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Anyone views active sponsor videos" ON public.sponsor_videos FOR SELECT USING (is_active OR public.has_role(auth.uid(),'admin'));
CREATE POLICY "Admins manage sponsor videos" ON public.sponsor_videos FOR ALL TO authenticated USING (public.has_role(auth.uid(),'admin')) WITH CHECK (public.has_role(auth.uid(),'admin'));
CREATE POLICY "Read sponsor video files" ON storage.objects FOR SELECT USING (bucket_id = 'sponsor-videos');
CREATE POLICY "Admins upload sponsor video files" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'sponsor-videos' AND public.has_role(auth.uid(),'admin'));
CREATE POLICY "Admins delete sponsor video files" ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'sponsor-videos' AND public.has_role(auth.uid(),'admin'));

-- Source migration: 20261128000000_create_camera_invitations.sql
-- Restore the camera invitation table required by the application and
-- the later room-security migrations. This table was referenced by code and
-- generated types but was absent from the committed migration history.
CREATE TABLE IF NOT EXISTS public.camera_invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES public.rooms(id) ON DELETE CASCADE,
  owner_id uuid NOT NULL REFERENCES public.auth_users(id) ON DELETE CASCADE,
  email text NOT NULL CHECK (length(trim(email)) BETWEEN 3 AND 320),
  token text NOT NULL UNIQUE DEFAULT (
    replace(gen_random_uuid()::text, '-', '') ||
    replace(gen_random_uuid()::text, '-', '')
  ),
  status text NOT NULL DEFAULT 'queued',
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '7 days'),
  opened_at timestamptz,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS camera_invitations_room_created_idx
  ON public.camera_invitations (room_id, created_at DESC);
CREATE INDEX IF NOT EXISTS camera_invitations_owner_idx
  ON public.camera_invitations (owner_id);
CREATE INDEX IF NOT EXISTS camera_invitations_token_idx
  ON public.camera_invitations (token);
ALTER TABLE public.camera_invitations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.camera_invitations FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.camera_invitations TO authenticated;
GRANT ALL ON TABLE public.camera_invitations TO service_role;
DROP POLICY IF EXISTS "Owners manage camera invitations" ON public.camera_invitations;
CREATE POLICY "Owners manage camera invitations"
  ON public.camera_invitations
  FOR ALL
  TO authenticated
  USING (owner_id = auth.uid())
  WITH CHECK (owner_id = auth.uid());

-- Source migration: 20261019000100_secure_room_access_and_health.sql
-- Secure camera-room privacy boundaries and UUID-based viewer access.
-- This migration intentionally replaces broad historical policies with owner-scoped access.

-- Rooms: owners manage their rooms; authenticated shared users can only read rooms shared with them.
DO $$
DECLARE
  policy_record RECORD;
BEGIN
  FOR policy_record IN
    SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'rooms'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.rooms', policy_record.policyname);
  END LOOP;
END $$;
CREATE POLICY "Room owners manage their rooms"
ON public.rooms
FOR ALL
TO authenticated
USING (owner_id = auth.uid())
WITH CHECK (owner_id = auth.uid());
CREATE POLICY "Shared users can read shared rooms"
ON public.rooms
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1
    FROM public.shared_access sa
    WHERE sa.room_id = rooms.id
      AND sa.is_active = true
      AND lower(sa.shared_with_email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  )
);
-- Camera heartbeats contain camera availability, network and battery metadata.
DO $$
DECLARE
  policy_record RECORD;
BEGIN
  FOR policy_record IN
    SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'camera_heartbeats'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.camera_heartbeats', policy_record.policyname);
  END LOOP;
END $$;
CREATE POLICY "Camera owners manage their heartbeats"
ON public.camera_heartbeats
FOR ALL
TO authenticated
USING (user_id = auth.uid())
WITH CHECK (user_id = auth.uid());
-- Private recordings belong only to the camera owner.
DO $$
DECLARE
  policy_record RECORD;
BEGIN
  FOR policy_record IN
    SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'recordings'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.recordings', policy_record.policyname);
  END LOOP;
END $$;
CREATE POLICY "Owners manage their recordings"
ON public.recordings
FOR ALL
TO authenticated
USING (user_id = auth.uid())
WITH CHECK (user_id = auth.uid());
-- Baby sleep/cry analytics are private account data.
DO $$
DECLARE
  policy_record RECORD;
BEGIN
  FOR policy_record IN
    SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'sleep_events'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.sleep_events', policy_record.policyname);
  END LOOP;
END $$;
CREATE POLICY "Owners manage their sleep events"
ON public.sleep_events
FOR ALL
TO authenticated
USING (user_id = auth.uid())
WITH CHECK (user_id = auth.uid());
-- Per-user camera preferences stay private.
DO $$
DECLARE
  policy_record RECORD;
BEGIN
  FOR policy_record IN
    SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'user_camera_settings'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.user_camera_settings', policy_record.policyname);
  END LOOP;
END $$;
CREATE POLICY "Users manage their camera settings"
ON public.user_camera_settings
FOR ALL
TO authenticated
USING (user_id = auth.uid())
WITH CHECK (user_id = auth.uid());
-- Profiles are account metadata and should not be world-readable.
DO $$
DECLARE
  policy_record RECORD;
BEGIN
  FOR policy_record IN
    SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'profiles'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.profiles', policy_record.policyname);
  END LOOP;
END $$;
CREATE POLICY "Users read their own profile"
ON public.profiles
FOR SELECT
TO authenticated
USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));
CREATE POLICY "Users create their own profile"
ON public.profiles
FOR INSERT
TO authenticated
WITH CHECK (user_id = auth.uid());
CREATE POLICY "Users update their own profile"
ON public.profiles
FOR UPDATE
TO authenticated
USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'))
WITH CHECK (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));
-- Invitations are validated through the RPC below rather than public table reads.
DO $$
DECLARE
  policy_record RECORD;
BEGIN
  FOR policy_record IN
    SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'camera_invitations'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.camera_invitations', policy_record.policyname);
  END LOOP;
END $$;
CREATE POLICY "Owners manage camera invitations"
ON public.camera_invitations
FOR ALL
TO authenticated
USING (owner_id = auth.uid())
WITH CHECK (owner_id = auth.uid());
-- Shared-access records are manageable only by the room owner/grantor.
DO $$
DECLARE
  policy_record RECORD;
BEGIN
  FOR policy_record IN
    SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'shared_access'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.shared_access', policy_record.policyname);
  END LOOP;
END $$;
CREATE POLICY "Grantors manage shared access"
ON public.shared_access
FOR ALL
TO authenticated
USING (granted_by = auth.uid())
WITH CHECK (granted_by = auth.uid());
-- Health status for a private viewer link. The UUID is the capability and this function
-- exposes only operational status, not stream credentials or room ownership data.
CREATE OR REPLACE FUNCTION public.get_camera_health(_room_id uuid)
RETURNS TABLE (
  status text,
  battery_level integer,
  network_quality text,
  last_heartbeat timestamptz
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    ch.status,
    ch.battery_level,
    ch.network_quality,
    ch.last_heartbeat
  FROM public.rooms r
  JOIN public.camera_heartbeats ch
    ON ch.room_name = r.room_name
   AND ch.user_id = r.owner_id
  WHERE r.id = _room_id
  ORDER BY ch.last_heartbeat DESC
  LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.get_camera_health(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_camera_health(uuid) TO anon, authenticated;
-- Return the room UUID so invitation flows can route through private viewer URLs.
DROP FUNCTION IF EXISTS public.validate_invitation(text);
CREATE FUNCTION public.validate_invitation(_token text)
RETURNS TABLE (
  expired boolean,
  opened_at timestamptz,
  room_id uuid,
  room_name text,
  room_type text
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  invitation_record RECORD;
BEGIN
  SELECT
    ci.id,
    ci.expires_at,
    ci.opened_at,
    r.id AS room_id,
    r.room_name,
    r.room_type
  INTO invitation_record
  FROM public.camera_invitations ci
  JOIN public.rooms r ON r.id = ci.room_id
  WHERE ci.token = _token
  LIMIT 1;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  UPDATE public.camera_invitations
  SET opened_at = COALESCE(opened_at, now())
  WHERE id = invitation_record.id;

  RETURN QUERY
  SELECT
    invitation_record.expires_at <= now(),
    COALESCE(invitation_record.opened_at, now()),
    invitation_record.room_id,
    invitation_record.room_name,
    invitation_record.room_type;
END;
$$;
REVOKE ALL ON FUNCTION public.validate_invitation(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.validate_invitation(text) TO anon, authenticated;
-- Security scan remediation (2026-12-02)
--   * Storage allowance enforced server-side (was client-side only)
--   * Camera/room limits enforced server-side (was client-side only)
--   * No table policy may let everyone through with USING (true)
--   * sponsor-videos files are no longer downloadable by anyone
--   * Revoked family shares are closed at the database level
-- Every statement is idempotent so this migration can be applied to any copy
-- of the BabyCam backend.

-- ─── Plan helpers ──────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.is_pro(_user_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.subscriptions s
    WHERE s.user_id = _user_id
      AND s.plan = 'pro'
      AND s.status IN ('active', 'trialing')
      AND (s.current_period_end IS NULL OR s.current_period_end > now())
  );
$$;

CREATE OR REPLACE FUNCTION public.storage_quota_bytes(_user_id uuid)
RETURNS bigint
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN public.has_role(_user_id, 'admin'::public.app_role) THEN 100::bigint * 1024 * 1024 * 1024 -- founder/admin
    WHEN public.is_pro(_user_id) THEN 10::bigint * 1024 * 1024 * 1024   -- 10 GB Pro
    ELSE 500::bigint * 1024 * 1024                                     -- 500 MB Free
  END;
$$;

CREATE OR REPLACE FUNCTION public.storage_used_bytes(_user_id uuid)
RETURNS bigint
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, storage
AS $$
  SELECT COALESCE(SUM(COALESCE((o.metadata ->> 'size')::bigint, 0)), 0)::bigint
  FROM storage.objects o
  WHERE o.bucket_id = 'recordings'
    AND (storage.foldername(o.name))[1] = _user_id::text;
$$;

CREATE OR REPLACE FUNCTION public.camera_limit(_user_id uuid)
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE WHEN public.has_role(_user_id, 'admin'::public.app_role) THEN 1000 ELSE GREATEST(1, COALESCE(
    (SELECT CASE WHEN public.is_pro(_user_id)
        THEN (s.setting_value ->> 'pro_max_cameras')::int
        ELSE (s.setting_value ->> 'free_max_cameras')::int
      END
     FROM public.app_settings s WHERE s.setting_key = 'app_config'),
    CASE WHEN public.is_pro(_user_id) THEN 10 ELSE 1 END
  )) END;
$$;

REVOKE ALL ON FUNCTION public.is_pro(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.storage_quota_bytes(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.storage_used_bytes(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.camera_limit(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_pro(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.storage_quota_bytes(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.storage_used_bytes(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.camera_limit(uuid) TO authenticated, service_role;

-- Current user's own usage, for the Recordings page meter.
CREATE OR REPLACE FUNCTION public.my_storage_usage()
RETURNS TABLE (used_bytes bigint, quota_bytes bigint)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.storage_used_bytes(auth.uid()), public.storage_quota_bytes(auth.uid())
  WHERE auth.uid() IS NOT NULL;
$$;
REVOKE ALL ON FUNCTION public.my_storage_usage() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_storage_usage() TO authenticated;

-- ─── 1. Storage allowance (recordings bucket) ──────────────────────────────
-- Per-file cap and media-only uploads; total quota enforced by policy below.
UPDATE storage.buckets
SET public = false,
    file_size_limit = 524288000, -- 500 MB per file
    allowed_mime_types = ARRAY['video/webm', 'video/mp4', 'video/quicktime', 'image/jpeg', 'image/png', 'image/webp']
WHERE id = 'recordings';

DROP POLICY IF EXISTS "Users can upload own recordings" ON storage.objects;
DROP POLICY IF EXISTS "Users can upload recordings" ON storage.objects;
DROP POLICY IF EXISTS "Users upload recordings within their storage allowance" ON storage.objects;
CREATE POLICY "Users upload recordings within their storage allowance"
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'recordings'
  AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
  AND public.storage_used_bytes((SELECT auth.uid())) < public.storage_quota_bytes((SELECT auth.uid()))
);

-- Overwriting an object could grow usage without a new INSERT; block updates.
DROP POLICY IF EXISTS "Users can update own recordings" ON storage.objects;

-- The recordings table must reflect the real stored size, not a client claim,
-- and a row may only point at an object the caller actually owns.
CREATE OR REPLACE FUNCTION public.enforce_recording_row()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, storage
AS $$
DECLARE
  actual_size bigint;
BEGIN
  IF (storage.foldername(NEW.file_path))[1] IS DISTINCT FROM NEW.user_id::text THEN
    RAISE EXCEPTION 'Recording path must be inside your own folder' USING ERRCODE = '42501';
  END IF;

  SELECT (o.metadata ->> 'size')::bigint INTO actual_size
  FROM storage.objects o
  WHERE o.bucket_id = 'recordings' AND o.name = NEW.file_path;

  IF actual_size IS NULL THEN
    RAISE EXCEPTION 'Upload the recording file before saving it' USING ERRCODE = '23503';
  END IF;

  NEW.file_size_bytes := actual_size;

  IF public.storage_used_bytes(NEW.user_id) > public.storage_quota_bytes(NEW.user_id) THEN
    RAISE EXCEPTION 'Cloud storage limit reached. Delete old recordings or upgrade to Pro.' USING ERRCODE = '53400';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS enforce_recording_row ON public.recordings;
CREATE TRIGGER enforce_recording_row
BEFORE INSERT OR UPDATE OF file_path, file_size_bytes, user_id ON public.recordings
FOR EACH ROW EXECUTE FUNCTION public.enforce_recording_row();

-- ─── 2. Camera limits ──────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.enforce_camera_limit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  existing integer;
  allowed integer;
BEGIN
  -- Serialize concurrent inserts per owner so parallel requests cannot race past the cap.
  PERFORM pg_advisory_xact_lock(hashtext('rooms:' || NEW.owner_id::text));
  SELECT count(*) INTO existing FROM public.rooms WHERE owner_id = NEW.owner_id;
  allowed := public.camera_limit(NEW.owner_id);
  IF existing >= allowed THEN
    RAISE EXCEPTION 'Camera limit reached (% of %). Upgrade to Pro for more cameras.', existing, allowed
      USING ERRCODE = '53400';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS enforce_camera_limit ON public.rooms;
CREATE TRIGGER enforce_camera_limit
BEFORE INSERT ON public.rooms
FOR EACH ROW EXECUTE FUNCTION public.enforce_camera_limit();

-- Moving a room to another owner would bypass the limit.
CREATE OR REPLACE FUNCTION public.prevent_room_owner_change()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.owner_id IS DISTINCT FROM OLD.owner_id THEN
    RAISE EXCEPTION 'Room ownership cannot be changed' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS prevent_room_owner_change ON public.rooms;
CREATE TRIGGER prevent_room_owner_change
BEFORE UPDATE OF owner_id ON public.rooms
FOR EACH ROW EXECUTE FUNCTION public.prevent_room_owner_change();

-- ─── 3. No "everyone" policies ─────────────────────────────────────────────
-- app_settings: only the three public, non-sensitive keys are readable.
DROP POLICY IF EXISTS "Anyone can read app settings" ON public.app_settings;
DROP POLICY IF EXISTS "Public app settings are readable" ON public.app_settings;
CREATE POLICY "Public app settings are readable"
ON public.app_settings
FOR SELECT
TO anon, authenticated
USING (setting_key IN ('app_config', 'ads', 'motion_recording'));

-- sponsor_videos: only active rows are visible; admins see all via their policy.
DROP POLICY IF EXISTS "Anyone views active sponsor videos" ON public.sponsor_videos;
DROP POLICY IF EXISTS "Active sponsor videos are visible" ON public.sponsor_videos;
CREATE POLICY "Active sponsor videos are visible"
ON public.sponsor_videos
FOR SELECT
TO anon, authenticated
USING (is_active = true);

-- Owner policies that lacked WITH CHECK let rows be re-pointed at other users.
DROP POLICY IF EXISTS "Owners can manage caregiver access" ON public.caregiver_access;
CREATE POLICY "Owners can manage caregiver access"
ON public.caregiver_access
FOR ALL
TO authenticated
USING ((SELECT auth.uid()) = owner_id)
WITH CHECK ((SELECT auth.uid()) = owner_id);

DROP POLICY IF EXISTS "Owners can manage shared recordings" ON public.shared_recordings;
CREATE POLICY "Owners can manage shared recordings"
ON public.shared_recordings
FOR ALL
TO authenticated
USING ((SELECT auth.uid()) = shared_by)
WITH CHECK ((SELECT auth.uid()) = shared_by);

-- ─── 4. sponsor-videos storage ─────────────────────────────────────────────
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('sponsor-videos', 'sponsor-videos', false, 5368709120, ARRAY['video/mp4', 'video/webm', 'video/quicktime'])
ON CONFLICT (id) DO UPDATE SET public = false;

-- Files are readable only while their sponsor_videos row is active (or by admins).
-- Clients get short-lived signed URLs; nobody can list or fetch arbitrary files.
-- Two policies: anon cannot execute has_role(), so the admin check must live in a
-- policy that only applies to signed-in users.
DROP POLICY IF EXISTS "Read sponsor video files" ON storage.objects;
DROP POLICY IF EXISTS "Read active sponsor video files" ON storage.objects;
DROP POLICY IF EXISTS "Admins read sponsor video files" ON storage.objects;
CREATE POLICY "Read active sponsor video files"
ON storage.objects
FOR SELECT
TO anon, authenticated
USING (
  bucket_id = 'sponsor-videos'
  AND EXISTS (
    SELECT 1 FROM public.sponsor_videos v
    WHERE v.storage_path = storage.objects.name AND v.is_active = true
  )
);
CREATE POLICY "Admins read sponsor video files"
ON storage.objects
FOR SELECT
TO authenticated
USING (
  bucket_id = 'sponsor-videos'
  AND public.has_role((SELECT auth.uid()), 'admin'::public.app_role)
);

-- ─── 5. Family share revocation ────────────────────────────────────────────
ALTER TABLE public.shared_access ADD COLUMN IF NOT EXISTS revoked_at timestamptz;
ALTER TABLE public.camera_invitations ADD COLUMN IF NOT EXISTS revoked_at timestamptz;

-- A revoked grant can never be silently re-activated with the same link.
CREATE OR REPLACE FUNCTION public.lock_revoked_share()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF OLD.is_active = true AND NEW.is_active = false THEN
    NEW.revoked_at := COALESCE(NEW.revoked_at, now());
  ELSIF OLD.is_active = false AND NEW.is_active = true THEN
    RAISE EXCEPTION 'A revoked link cannot be re-activated; create a new link instead' USING ERRCODE = '42501';
  END IF;
  IF NEW.access_code IS DISTINCT FROM OLD.access_code OR NEW.room_id IS DISTINCT FROM OLD.room_id THEN
    RAISE EXCEPTION 'Share links are immutable' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS lock_revoked_share ON public.shared_access;
CREATE TRIGGER lock_revoked_share
BEFORE UPDATE ON public.shared_access
FOR EACH ROW EXECUTE FUNCTION public.lock_revoked_share();

-- Revoked invitations stop validating on the landing page too.
CREATE OR REPLACE FUNCTION public.validate_invitation(_token text)
RETURNS TABLE (
  expired boolean,
  opened_at timestamptz,
  room_id uuid,
  room_name text,
  room_type text
)
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
#variable_conflict use_column
DECLARE
  invitation_record RECORD;
BEGIN
  SELECT ci.id, ci.expires_at, ci.opened_at, ci.revoked_at,
         r.id AS room_id, r.room_name, r.room_type
  INTO invitation_record
  FROM public.camera_invitations ci
  JOIN public.rooms r ON r.id = ci.room_id
  WHERE ci.token = _token;

  IF NOT FOUND THEN
    RETURN;
  END IF;

  IF invitation_record.revoked_at IS NOT NULL OR invitation_record.expires_at <= now() THEN
    RETURN QUERY SELECT true, invitation_record.opened_at, NULL::uuid, NULL::text, NULL::text;
    RETURN;
  END IF;

  UPDATE public.camera_invitations
  SET opened_at = COALESCE(opened_at, now())
  WHERE id = invitation_record.id;

  RETURN QUERY SELECT false, COALESCE(invitation_record.opened_at, now()),
    invitation_record.room_id, invitation_record.room_name, invitation_record.room_type;
END;
$$;
REVOKE ALL ON FUNCTION public.validate_invitation(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.validate_invitation(text) TO anon, authenticated;

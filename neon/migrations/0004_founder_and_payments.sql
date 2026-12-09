-- BabyCam billing integrity, plan enforcement, Founder Console, and ops-alert schema.


-- Source migration: 20261019000200_payment_and_role_integrity.sql
-- Final integrity constraints and least-privilege policies for account/payment data.

CREATE UNIQUE INDEX IF NOT EXISTS camera_heartbeats_user_room_unique
ON public.camera_heartbeats (user_id, room_name);
-- Subscription plans must be changed only by verified webhooks or admin/service-role code.
DO $$
DECLARE
  policy_record RECORD;
BEGIN
  FOR policy_record IN
    SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'subscriptions'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.subscriptions', policy_record.policyname);
  END LOOP;
END $$;
CREATE POLICY "Users read their own subscription"
ON public.subscriptions
FOR SELECT
TO authenticated
USING (user_id = auth.uid());
-- Payment history is read-only to its owner; service-role webhooks write it.
DO $$
DECLARE
  policy_record RECORD;
BEGIN
  FOR policy_record IN
    SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'payments'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.payments', policy_record.policyname);
  END LOOP;
END $$;
CREATE POLICY "Users read their own payments"
ON public.payments
FOR SELECT
TO authenticated
USING (user_id = auth.uid());
-- Role grants must never be self-service.
DO $$
DECLARE
  policy_record RECORD;
BEGIN
  FOR policy_record IN
    SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = 'user_roles'
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.user_roles', policy_record.policyname);
  END LOOP;
END $$;
CREATE POLICY "Users read their own roles"
ON public.user_roles
FOR SELECT
TO authenticated
USING (user_id = auth.uid());
CREATE POLICY "Admins manage roles"
ON public.user_roles
FOR ALL
TO authenticated
USING (public.has_role(auth.uid(), 'admin'))
WITH CHECK (public.has_role(auth.uid(), 'admin'));

-- Source migration: 20261019000300_fix_validate_invitation_volatility.sql
-- validate_invitation records first-open time, so it must be VOLATILE rather than STABLE.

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
VOLATILE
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

-- Source migration: 20261119000100_fix_shared_access_and_expired_invites.sql
-- Follow-up hardening for review findings on private room sharing.
-- This migration is additive and safe to apply after the 20261019 security migrations.

-- A grantor may only manage shares for rooms they own. Recipients may read only
-- their own active grant so the room RLS policy can evaluate membership.
-- Use a SECURITY DEFINER predicate to avoid recursive RLS evaluation:
-- rooms policies inspect shared_access, so shared_access policies must not query rooms directly.
CREATE OR REPLACE FUNCTION public.is_room_owner(_room_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.rooms r
    WHERE r.id = _room_id AND r.owner_id = auth.uid()
  );
$$;
REVOKE ALL ON FUNCTION public.is_room_owner(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_room_owner(uuid) TO authenticated;
DROP POLICY IF EXISTS "Grantors manage shared access" ON public.shared_access;
DROP POLICY IF EXISTS "Recipients read their active shared access" ON public.shared_access;
CREATE POLICY "Room owners manage shared access"
ON public.shared_access
FOR ALL
TO authenticated
USING (
  granted_by = auth.uid()
  AND public.is_room_owner(shared_access.room_id)
)
WITH CHECK (
  granted_by = auth.uid()
  AND public.is_room_owner(shared_access.room_id)
);
CREATE POLICY "Recipients read their active shared access"
ON public.shared_access
FOR SELECT
TO authenticated
USING (
  is_active = true
  AND lower(shared_with_email) = lower(coalesce(auth.jwt() ->> 'email', ''))
);
-- Invitation grants are also restricted to rooms owned by the inviter.
DROP POLICY IF EXISTS "Owners manage camera invitations" ON public.camera_invitations;
CREATE POLICY "Owners manage invitations for their rooms"
ON public.camera_invitations
FOR ALL
TO authenticated
USING (
  owner_id = auth.uid()
  AND public.is_room_owner(camera_invitations.room_id)
)
WITH CHECK (
  owner_id = auth.uid()
  AND public.is_room_owner(camera_invitations.room_id)
);
-- The room UUID is a viewer capability in the current implementation. Never
-- return it from an expired invitation, otherwise the invitation expiry is bypassed.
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
    CASE WHEN invitation_record.expires_at > now() THEN invitation_record.room_id ELSE NULL::uuid END,
    CASE WHEN invitation_record.expires_at > now() THEN invitation_record.room_name ELSE NULL::text END,
    CASE WHEN invitation_record.expires_at > now() THEN invitation_record.room_type ELSE NULL::text END;
END;
$$;
REVOKE ALL ON FUNCTION public.validate_invitation(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.validate_invitation(text) TO anon, authenticated;

-- Source migration: 20261119000200_allow_verified_bitpay_subscriptions.sql
-- BitPay is a supported subscription provider after invoice verification is enabled.
-- Keep the accepted set aligned with the checkout providers exposed by the application
-- plus 'referral' (free Pro granted by claim-referral/verify-referral).
ALTER TABLE public.subscriptions
  DROP CONSTRAINT IF EXISTS subscriptions_payment_provider_check;
ALTER TABLE public.subscriptions
  ADD CONSTRAINT subscriptions_payment_provider_check
  CHECK (payment_provider IN ('stripe', 'paypal', 'paymongo', 'mpesa', 'bitpay', 'admin_grant', 'referral'));

-- Source migration: 20261119000300_add_payment_webhook_event_deduplication.sql
-- Record provider webhook events so retries cannot grant duplicate payments
-- or extend a subscription repeatedly. Only service-role webhook handlers write here.
CREATE TABLE IF NOT EXISTS public.payment_webhook_events (
  provider TEXT NOT NULL CHECK (provider IN ('stripe', 'paymongo', 'bitpay')),
  event_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'processing'
    CHECK (status IN ('processing', 'processed', 'failed')),
  received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  processed_at TIMESTAMPTZ,
  last_error TEXT,
  PRIMARY KEY (provider, event_id)
);
ALTER TABLE public.payment_webhook_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.payment_webhook_events FROM anon, authenticated;
CREATE INDEX IF NOT EXISTS payment_webhook_events_received_at_idx
ON public.payment_webhook_events (received_at DESC);

-- Source migration: 20261119000500_unique_provider_payment_ids.sql
-- Prevent duplicate payment rows when a provider webhook races the checkout response
-- or when a provider retries the same invoice notification.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM public.payments
    WHERE provider_payment_id IS NOT NULL
    GROUP BY payment_provider, provider_payment_id
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Duplicate provider payment IDs exist; reconcile payments before applying payments_provider_payment_unique';
  END IF;
END $$;
CREATE UNIQUE INDEX IF NOT EXISTS payments_provider_payment_unique
ON public.payments (payment_provider, provider_payment_id);

-- Source migration: 20261128001000_lockdown_rpc_and_fk_indexes.sql
-- Lock down trigger-only and authorization helper RPCs.
-- Public viewer endpoints remain executable by anon/authenticated:
-- get_camera_health(uuid) and validate_invitation(text).
REVOKE ALL ON FUNCTION public.auto_assign_founder_admin() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated;
REVOKE ALL ON FUNCTION public.is_room_owner(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_room_owner(uuid) TO authenticated;
-- Cover foreign-key lookups and deletes with indexes.
CREATE INDEX IF NOT EXISTS growth_measurements_baby_id_idx ON public.growth_measurements (baby_id);
CREATE INDEX IF NOT EXISTS milestones_baby_id_idx ON public.milestones (baby_id);
CREATE INDEX IF NOT EXISTS payments_subscription_id_idx ON public.payments (subscription_id);
CREATE INDEX IF NOT EXISTS rooms_owner_id_idx ON public.rooms (owner_id);
CREATE INDEX IF NOT EXISTS shared_access_granted_by_idx ON public.shared_access (granted_by);
CREATE INDEX IF NOT EXISTS shared_access_room_id_idx ON public.shared_access (room_id);
CREATE INDEX IF NOT EXISTS shared_recordings_recording_id_idx ON public.shared_recordings (recording_id);

-- Source migration: 20261128002000_fix_invitation_token_length.sql
-- Invitation tokens must match the 48-hex-character format enforced by
-- livekit-token and generated by the resend flow (192 bits of entropy).
ALTER TABLE public.camera_invitations
  ALTER COLUMN token SET DEFAULT (
    replace(gen_random_uuid()::text, '-', '') ||
    substr(replace(gen_random_uuid()::text, '-', ''), 1, 16)
  );

-- Source migration: 20261128003000_optimize_rls_auth_initplans.sql
-- Evaluate auth.uid()/auth.jwt() once per statement rather than once per row.
-- Preserve each policy's table, name, command, role list, permissive mode,
-- USING expression and WITH CHECK expression.
DO $$
DECLARE
  policy_record record;
  role_list text;
  using_expression text;
  check_expression text;
  create_statement text;
BEGIN
  FOR policy_record IN
    SELECT *
    FROM pg_policies
    WHERE schemaname IN ('public', 'storage')
      AND (
        coalesce(qual, '') LIKE '%auth.uid()%'
        OR coalesce(qual, '') LIKE '%auth.jwt()%'
        OR coalesce(with_check, '') LIKE '%auth.uid()%'
        OR coalesce(with_check, '') LIKE '%auth.jwt()%'
      )
  LOOP
    SELECT string_agg(
      CASE WHEN role_name::text = 'public' THEN 'PUBLIC'
           ELSE quote_ident(role_name::text)
      END,
      ', ' ORDER BY role_name
    )
    INTO role_list
    FROM unnest(policy_record.roles) AS role_name;

    using_expression := replace(
      replace(policy_record.qual, 'auth.uid()', '(select auth.uid())'),
      'auth.jwt()', '(select auth.jwt())'
    );
    check_expression := replace(
      replace(policy_record.with_check, 'auth.uid()', '(select auth.uid())'),
      'auth.jwt()', '(select auth.jwt())'
    );

    EXECUTE format(
      'DROP POLICY IF EXISTS %I ON %I.%I',
      policy_record.policyname,
      policy_record.schemaname,
      policy_record.tablename
    );

    create_statement := format(
      'CREATE POLICY %I ON %I.%I AS %s FOR %s TO %s',
      policy_record.policyname,
      policy_record.schemaname,
      policy_record.tablename,
      policy_record.permissive,
      policy_record.cmd,
      role_list
    );

    IF using_expression IS NOT NULL THEN
      create_statement := create_statement || format(' USING (%s)', using_expression);
    END IF;
    IF check_expression IS NOT NULL THEN
      create_statement := create_statement || format(' WITH CHECK (%s)', check_expression);
    END IF;

    EXECUTE create_statement;
  END LOOP;
END
$$;

-- Source migration: 20261128004000_drop_duplicate_heartbeat_index.sql
-- The table's UNIQUE(user_id, room_name) constraint already owns an equivalent
-- unique index. Remove the redundant manually-created index.
DROP INDEX IF EXISTS public.camera_heartbeats_user_room_unique;

-- Source migration: 20261202130000_enforce_plan_limits_and_tighten_access.sql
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

-- Source migration: 20261202160000_founder_command_center.sql
-- Founder Command Center: live presence + admin-only metrics and controls.
-- All read paths are SECURITY DEFINER functions that first check the admin role,
-- so no table policy is widened.

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS language text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS timezone text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS platform text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS last_seen_at timestamptz;
CREATE INDEX IF NOT EXISTS profiles_last_seen_at_idx ON public.profiles (last_seen_at DESC);
-- Called by the app every couple of minutes while a signed-in user has it open.
CREATE OR REPLACE FUNCTION public.touch_presence(_language text, _timezone text, _platform text)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.profiles
  SET language = left(_language, 20),
      timezone = left(_timezone, 64),
      platform = left(_platform, 32),
      last_seen_at = now()
  WHERE user_id = auth.uid();
$$;
REVOKE ALL ON FUNCTION public.touch_presence(text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.touch_presence(text, text, text) TO authenticated;
CREATE OR REPLACE FUNCTION public.assert_founder()
RETURNS void
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN
    RAISE EXCEPTION 'Founder access only' USING ERRCODE = '42501';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.assert_founder() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.assert_founder() TO authenticated;
CREATE OR REPLACE FUNCTION public.founder_metrics()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth, storage
AS $$
DECLARE result jsonb;
BEGIN
  PERFORM public.assert_founder();
  SELECT jsonb_build_object(
    'generated_at', now(),
    'users_total', (SELECT count(*) FROM public.auth_users),
    'users_24h', (SELECT count(*) FROM public.auth_users AS users WHERE created_at > now() - interval '24 hours'),
    'users_7d', (SELECT count(*) FROM public.auth_users AS users WHERE created_at > now() - interval '7 days'),
    'users_30d', (SELECT count(*) FROM public.auth_users AS users WHERE created_at > now() - interval '30 days'),
    'online_now', (SELECT count(*) FROM public.profiles WHERE last_seen_at > now() - interval '5 minutes'),
    'active_24h', (SELECT count(DISTINCT u.id) FROM public.auth_users u LEFT JOIN public.profiles p ON p.user_id = u.id
                   WHERE u.last_sign_in_at > now() - interval '24 hours' OR p.last_seen_at > now() - interval '24 hours'),
    'active_7d', (SELECT count(DISTINCT u.id) FROM public.auth_users u LEFT JOIN public.profiles p ON p.user_id = u.id
                  WHERE u.last_sign_in_at > now() - interval '7 days' OR p.last_seen_at > now() - interval '7 days'),
    'unconfirmed', (SELECT count(*) FROM public.auth_users AS users WHERE email_confirmed_at IS NULL),
    'pro_active', (SELECT count(*) FROM public.subscriptions WHERE plan = 'pro' AND status IN ('active','trialing')
                   AND (current_period_end IS NULL OR current_period_end > now())),
    'pro_by_provider', (SELECT coalesce(jsonb_object_agg(coalesce(payment_provider,'unknown'), n), '{}'::jsonb) FROM (
                         SELECT payment_provider, count(*) AS n FROM public.subscriptions WHERE plan = 'pro' AND status IN ('active','trialing')
                         AND (current_period_end IS NULL OR current_period_end > now()) GROUP BY 1) x),
    'rooms_total', (SELECT count(*) FROM public.rooms),
    'rooms_7d', (SELECT count(*) FROM public.rooms WHERE created_at > now() - interval '7 days'),
    'cameras_live', (SELECT count(*) FROM public.camera_heartbeats WHERE last_heartbeat > now() - interval '2 minutes' AND stream_active),
    'cameras_seen_24h', (SELECT count(*) FROM public.camera_heartbeats WHERE last_heartbeat > now() - interval '24 hours'),
    'recordings_total', (SELECT count(*) FROM public.recordings),
    'snapshots_total', (SELECT count(*) FROM public.recordings WHERE trigger_type = 'snapshot'),
    'storage_bytes', (SELECT coalesce(sum((metadata->>'size')::bigint),0) FROM storage.objects),
    'shares_active', (SELECT count(*) FROM public.shared_access WHERE is_active),
    'invitations_30d', (SELECT count(*) FROM public.camera_invitations WHERE created_at > now() - interval '30 days'),
    'referrals_pending', (SELECT count(*) FROM public.referrals WHERE status = 'pending'),
    'revenue_30d', (SELECT coalesce(jsonb_object_agg(cur, cents), '{}'::jsonb) FROM (
                     SELECT upper(coalesce(currency,'usd')) AS cur, sum(amount_cents) AS cents FROM public.payments
                     WHERE status IN ('completed','succeeded','paid','confirmed') AND created_at > now() - interval '30 days' GROUP BY 1) x),
    'revenue_all', (SELECT coalesce(jsonb_object_agg(cur, cents), '{}'::jsonb) FROM (
                     SELECT upper(coalesce(currency,'usd')) AS cur, sum(amount_cents) AS cents FROM public.payments
                     WHERE status IN ('completed','succeeded','paid','confirmed') GROUP BY 1) x),
    'signups_by_day', (SELECT coalesce(jsonb_agg(jsonb_build_object('day', g.d::date, 'n', coalesce(s.n,0)) ORDER BY g.d), '[]'::jsonb) FROM
                        generate_series(date_trunc('day', now()) - interval '29 days', date_trunc('day', now()), interval '1 day') AS g(d)
                        LEFT JOIN (SELECT date_trunc('day', created_at) AS dday, count(*) AS n FROM public.auth_users GROUP BY 1) s ON s.dday = g.d),
    'languages', (SELECT coalesce(jsonb_agg(jsonb_build_object('k', k, 'n', n) ORDER BY n DESC), '[]'::jsonb) FROM (
                   SELECT coalesce(language,'unknown') AS k, count(*) AS n FROM public.profiles GROUP BY 1 ORDER BY 2 DESC LIMIT 25) x),
    'timezones', (SELECT coalesce(jsonb_agg(jsonb_build_object('k', k, 'n', n) ORDER BY n DESC), '[]'::jsonb) FROM (
                   SELECT coalesce(timezone,'unknown') AS k, count(*) AS n FROM public.profiles GROUP BY 1 ORDER BY 2 DESC LIMIT 25) x),
    'platforms', (SELECT coalesce(jsonb_agg(jsonb_build_object('k', k, 'n', n) ORDER BY n DESC), '[]'::jsonb) FROM (
                   SELECT coalesce(platform,'unknown') AS k, count(*) AS n FROM public.profiles GROUP BY 1 ORDER BY 2 DESC LIMIT 10) x),
    'live_cameras', (SELECT coalesce(jsonb_agg(jsonb_build_object(
                        'room', h.room_name, 'owner', u.email, 'network', h.network_type, 'quality', h.network_quality,
                        'battery', h.battery_level, 'streaming', h.stream_active, 'last', h.last_heartbeat) ORDER BY h.last_heartbeat DESC), '[]'::jsonb)
                     FROM public.camera_heartbeats h LEFT JOIN public.auth_users u ON u.id = h.user_id
                     WHERE h.last_heartbeat > now() - interval '10 minutes')
  ) INTO result;
  RETURN result;
END;
$$;
REVOKE ALL ON FUNCTION public.founder_metrics() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.founder_metrics() TO authenticated;
CREATE OR REPLACE FUNCTION public.founder_users(_search text DEFAULT NULL, _limit integer DEFAULT 100)
RETURNS TABLE (
  user_id uuid, email text, display_name text, created_at timestamptz, last_sign_in_at timestamptz,
  last_seen_at timestamptz, confirmed boolean, plan text, plan_provider text, plan_ends timestamptz,
  rooms bigint, recordings bigint, language text, timezone text, platform text, is_admin boolean
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
  PERFORM public.assert_founder();
  RETURN QUERY
  SELECT u.id, u.email::text, p.display_name, u.created_at, u.last_sign_in_at, p.last_seen_at,
         u.email_confirmed_at IS NOT NULL,
         CASE WHEN public.is_pro(u.id) THEN 'pro' ELSE 'free' END,
         s.payment_provider, s.current_period_end,
         (SELECT count(*) FROM public.rooms r WHERE r.owner_id = u.id),
         (SELECT count(*) FROM public.recordings rc WHERE rc.user_id = u.id),
         p.language, p.timezone, p.platform,
         public.has_role(u.id, 'admin'::public.app_role)
  FROM public.auth_users u
  LEFT JOIN public.profiles p ON p.user_id = u.id
  LEFT JOIN public.subscriptions s ON s.user_id = u.id
  WHERE _search IS NULL OR _search = ''
     OR u.email ILIKE '%' || _search || '%'
     OR p.display_name ILIKE '%' || _search || '%'
  ORDER BY greatest(coalesce(p.last_seen_at, 'epoch'), coalesce(u.last_sign_in_at, 'epoch'), u.created_at) DESC
  LIMIT least(greatest(coalesce(_limit, 100), 1), 1000);
END;
$$;
REVOKE ALL ON FUNCTION public.founder_users(text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.founder_users(text, integer) TO authenticated;
-- Grant or extend Pro for a user (comp accounts, support, partners).
CREATE OR REPLACE FUNCTION public.founder_set_pro(_user_id uuid, _days integer)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM public.assert_founder();
  IF _days IS NULL OR _days <= 0 THEN
    UPDATE public.subscriptions
    SET plan = 'free', status = 'canceled', current_period_end = now(), updated_at = now()
    WHERE user_id = _user_id;
    RETURN;
  END IF;
  INSERT INTO public.subscriptions (user_id, plan, status, payment_provider, current_period_start, current_period_end, cancel_at_period_end)
  VALUES (_user_id, 'pro', 'active', 'admin_grant', now(), now() + make_interval(days => _days), true)
  ON CONFLICT (user_id) DO UPDATE
  SET plan = 'pro', status = 'active', payment_provider = 'admin_grant',
      current_period_start = now(),
      current_period_end = greatest(coalesce(public.subscriptions.current_period_end, now()), now()) + make_interval(days => _days),
      cancel_at_period_end = true, updated_at = now();
END;
$$;
REVOKE ALL ON FUNCTION public.founder_set_pro(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.founder_set_pro(uuid, integer) TO authenticated;
-- Pro is advertised as unlimited rooms; support email for the whole app.
UPDATE public.app_settings
SET setting_value = setting_value || jsonb_build_object('pro_max_cameras', 1000, 'support_email', 'ceo@babycam.io')
WHERE setting_key = 'app_config';

-- Source migration: 20261202170000_ops_alerts.sql
-- Operational alerts: problems reported by the app (crashes, failed streams,
-- user "report a problem") are stored and emailed to the support address
-- (app_config.support_email, default ceo@babycam.io) as a digest every 10 minutes,
-- plus a daily founder report. Email is sent through Resend with the API key
-- kept in Supabase Vault under the name 'resend_api_key'.

CREATE TABLE IF NOT EXISTS public.ops_alerts (
  id bigserial PRIMARY KEY,
  kind text NOT NULL,
  message text NOT NULL,
  context jsonb NOT NULL DEFAULT '{}'::jsonb,
  user_id uuid,
  fingerprint text,
  occurrences integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  emailed_at timestamptz
);
ALTER TABLE public.ops_alerts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.ops_alerts FROM anon, authenticated;
CREATE INDEX IF NOT EXISTS ops_alerts_pending_idx ON public.ops_alerts (emailed_at) WHERE emailed_at IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS ops_alerts_fingerprint_open_idx ON public.ops_alerts (fingerprint) WHERE emailed_at IS NULL;
DROP POLICY IF EXISTS "Founder reads ops alerts" ON public.ops_alerts;
CREATE POLICY "Founder reads ops alerts" ON public.ops_alerts FOR SELECT TO authenticated
USING (public.has_role((SELECT auth.uid()), 'admin'::public.app_role));
GRANT SELECT ON public.ops_alerts TO authenticated;
-- Anyone (including signed-out viewers) can report a problem; repeats of the same
-- problem are merged so a crash loop sends one line, not thousands.
CREATE OR REPLACE FUNCTION public.report_problem(_kind text, _message text, _context jsonb DEFAULT '{}'::jsonb)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE fp text;
BEGIN
  IF (SELECT count(*) FROM public.ops_alerts WHERE created_at > now() - interval '1 minute') > 60 THEN
    RETURN; -- global flood guard
  END IF;
  _kind := left(coalesce(nullif(_kind, ''), 'problem'), 40);
  _message := left(coalesce(_message, ''), 2000);
  fp := md5(_kind || ':' || left(_message, 300));
  INSERT INTO public.ops_alerts (kind, message, context, user_id, fingerprint)
  VALUES (_kind, _message, coalesce(_context, '{}'::jsonb) - 'password' - 'token', auth.uid(), fp)
  ON CONFLICT (fingerprint) WHERE emailed_at IS NULL
  DO UPDATE SET occurrences = public.ops_alerts.occurrences + 1, last_seen_at = now();
END;
$$;
REVOKE ALL ON FUNCTION public.report_problem(text, text, jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.report_problem(text, text, jsonb) TO anon, authenticated;
CREATE OR REPLACE FUNCTION public.ops_support_email()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT coalesce(nullif((SELECT setting_value->>'support_email' FROM public.app_settings WHERE setting_key = 'app_config'), ''), 'ceo@babycam.io');
$$;
REVOKE ALL ON FUNCTION public.ops_support_email() FROM PUBLIC, anon, authenticated;
CREATE OR REPLACE FUNCTION public.ops_send_email(_subject text, _text text)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, vault, net
AS $$
DECLARE api_key text; req bigint;
BEGIN
  SELECT decrypted_secret INTO api_key FROM vault.decrypted_secrets WHERE name = 'resend_api_key' LIMIT 1;
  IF api_key IS NULL THEN
    RAISE NOTICE 'resend_api_key not set; email skipped';
    RETURN NULL;
  END IF;
  SELECT net.http_post(
    url := 'https://api.resend.com/emails',
    headers := jsonb_build_object('Authorization', 'Bearer ' || api_key, 'Content-Type', 'application/json'),
    body := jsonb_build_object(
      'from', coalesce((SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'ops_email_from' LIMIT 1), 'BabyCam.io Ops <alerts@crickethub.io>'),
      'to', jsonb_build_array(public.ops_support_email()),
      'subject', _subject,
      'text', _text)
  ) INTO req;
  RETURN req;
END;
$$;
REVOKE ALL ON FUNCTION public.ops_send_email(text, text) FROM PUBLIC, anon, authenticated;
CREATE OR REPLACE FUNCTION public.ops_send_alert_digest()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE body text; n int; ids bigint[];
BEGIN
  SELECT array_agg(id ORDER BY id), count(*) INTO ids, n
  FROM (SELECT id FROM public.ops_alerts WHERE emailed_at IS NULL ORDER BY id LIMIT 50) x;
  IF coalesce(n, 0) = 0 THEN RETURN; END IF;
  SELECT string_agg(format('• [%s] %s%s%s  (%s UTC)%s', a.kind,
           left(a.message, 400),
           CASE WHEN a.occurrences > 1 THEN format('  ×%s', a.occurrences) ELSE '' END,
           CASE WHEN a.user_id IS NOT NULL THEN ' — user ' || coalesce((SELECT email FROM public.auth_users u WHERE u.id = a.user_id), a.user_id::text) ELSE '' END,
           to_char(a.last_seen_at AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI'),
           CASE WHEN a.context <> '{}'::jsonb THEN E'\n    ' || left(a.context::text, 500) ELSE '' END),
         E'\n\n' ORDER BY a.id)
  INTO body FROM public.ops_alerts a WHERE a.id = ANY(ids);
  PERFORM public.ops_send_email(format('BabyCam.io: %s problem report(s) need attention', n),
    body || E'\n\nOpen the Command Center: https://babycam.io/admin');
  UPDATE public.ops_alerts SET emailed_at = now() WHERE id = ANY(ids);
END;
$$;
REVOKE ALL ON FUNCTION public.ops_send_alert_digest() FROM PUBLIC, anon, authenticated;
CREATE OR REPLACE FUNCTION public.ops_send_daily_report()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, storage
AS $$
DECLARE t text;
BEGIN
  SELECT format(E'BabyCam.io daily founder report\n\n'
    'Users: %s total, +%s in last 24h, +%s in 7 days\n'
    'Active: %s in 24h, %s in 7 days\n'
    'Pro subscribers: %s\n'
    'Rooms: %s · cameras seen in 24h: %s\n'
    'Cloud files: %s · storage %s MB\n'
    'Active share links: %s\n'
    'Unconfirmed signups: %s\n'
    'Problem reports in 24h: %s\n\n'
    'Command Center: https://babycam.io/admin',
    (SELECT count(*) FROM public.auth_users),
    (SELECT count(*) FROM public.auth_users AS users WHERE created_at > now() - interval '24 hours'),
    (SELECT count(*) FROM public.auth_users AS users WHERE created_at > now() - interval '7 days'),
    (SELECT count(DISTINCT u.id) FROM public.auth_users u LEFT JOIN public.profiles p ON p.user_id = u.id
      WHERE u.last_sign_in_at > now() - interval '24 hours' OR p.last_seen_at > now() - interval '24 hours'),
    (SELECT count(DISTINCT u.id) FROM public.auth_users u LEFT JOIN public.profiles p ON p.user_id = u.id
      WHERE u.last_sign_in_at > now() - interval '7 days' OR p.last_seen_at > now() - interval '7 days'),
    (SELECT count(*) FROM public.subscriptions WHERE plan = 'pro' AND status IN ('active','trialing') AND (current_period_end IS NULL OR current_period_end > now())),
    (SELECT count(*) FROM public.rooms),
    (SELECT count(*) FROM public.camera_heartbeats WHERE last_heartbeat > now() - interval '24 hours'),
    (SELECT count(*) FROM public.recordings),
    (SELECT round(coalesce(sum((metadata->>'size')::bigint),0) / 1e6) FROM storage.objects),
    (SELECT count(*) FROM public.shared_access WHERE is_active),
    (SELECT count(*) FROM public.auth_users AS users WHERE email_confirmed_at IS NULL),
    (SELECT coalesce(sum(occurrences),0) FROM public.ops_alerts WHERE last_seen_at > now() - interval '24 hours'))
  INTO t;
  PERFORM public.ops_send_email('BabyCam.io daily report — ' || to_char(now() AT TIME ZONE 'Asia/Manila', 'Mon DD'), t);
END;
$$;
REVOKE ALL ON FUNCTION public.ops_send_daily_report() FROM PUBLIC, anon, authenticated;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname IN ('ops-alert-digest', 'ops-daily-report');
    PERFORM cron.schedule('ops-alert-digest', '*/10 * * * *', 'SELECT public.ops_send_alert_digest()');
    PERFORM cron.schedule('ops-daily-report', '0 0 * * *', 'SELECT public.ops_send_daily_report()'); -- 08:00 Manila
  END IF;
END $$;
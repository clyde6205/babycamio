-- Free plan becomes a free trial: 60 days from sign-up (app_config.free_trial_days), then Pro is needed.
-- Admins are never locked. Live video (livekit-token) and new cameras are refused once a trial ends.
CREATE OR REPLACE FUNCTION public.free_trial_days()
RETURNS integer
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT greatest(1, coalesce(nullif((SELECT setting_value->>'free_trial_days' FROM public.app_settings WHERE setting_key = 'app_config'), '')::int, 60));
$$;

CREATE OR REPLACE FUNCTION public.access_status(_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  signed_up timestamptz;
  ends timestamptz;
  pro boolean;
  admin boolean;
BEGIN
  SELECT created_at INTO signed_up FROM auth.users WHERE id = _user_id;
  IF signed_up IS NULL THEN
    RETURN jsonb_build_object('locked', true, 'reason', 'no_account');
  END IF;
  ends := signed_up + make_interval(days => public.free_trial_days());
  pro := public.is_pro(_user_id);
  admin := public.has_role(_user_id, 'admin'::public.app_role);
  RETURN jsonb_build_object(
    'pro', pro,
    'admin', admin,
    'trial_days', public.free_trial_days(),
    'trial_ends_at', ends,
    'days_left', greatest(0, ceil(extract(epoch FROM (ends - now())) / 86400)::int),
    'locked', NOT pro AND NOT admin AND now() >= ends
  );
END;
$$;
REVOKE ALL ON FUNCTION public.access_status(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.access_status(uuid) TO service_role;

-- The signed-in user's own status (used by the app to show the countdown and the lock screen).
CREATE OR REPLACE FUNCTION public.my_access()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.access_status(auth.uid());
$$;
REVOKE ALL ON FUNCTION public.my_access() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.my_access() TO authenticated;

-- No new cameras after the trial ends.
CREATE OR REPLACE FUNCTION public.enforce_camera_limit()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  existing integer;
  allowed integer;
BEGIN
  IF (public.access_status(NEW.owner_id)->>'locked')::boolean THEN
    RAISE EXCEPTION 'Your free trial has ended. Upgrade to Pro to keep using BabyCam.io.' USING ERRCODE = '53400';
  END IF;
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
$function$;

UPDATE public.app_settings
SET setting_value = setting_value || '{"free_trial_days": 60}'::jsonb
WHERE setting_key = 'app_config' AND NOT (setting_value ? 'free_trial_days');

-- The AI Engine's health-check account is internal and never locked.
CREATE OR REPLACE FUNCTION public.access_status(_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  signed_up timestamptz;
  mail text;
  ends timestamptz;
  pro boolean;
  admin boolean;
BEGIN
  SELECT created_at, lower(email) INTO signed_up, mail FROM auth.users WHERE id = _user_id;
  IF signed_up IS NULL THEN
    RETURN jsonb_build_object('locked', true, 'reason', 'no_account');
  END IF;
  ends := signed_up + make_interval(days => public.free_trial_days());
  pro := public.is_pro(_user_id);
  admin := public.has_role(_user_id, 'admin'::public.app_role) OR mail = 'engine-selftest@babycam.io';
  RETURN jsonb_build_object(
    'pro', pro,
    'admin', admin,
    'trial_days', public.free_trial_days(),
    'trial_ends_at', ends,
    'days_left', greatest(0, ceil(extract(epoch FROM (ends - now())) / 86400)::int),
    'locked', NOT pro AND NOT admin AND now() >= ends
  );
END;
$$;
REVOKE ALL ON FUNCTION public.access_status(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.access_status(uuid) TO service_role;

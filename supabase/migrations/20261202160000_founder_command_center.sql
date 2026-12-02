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
    'users_total', (SELECT count(*) FROM auth.users),
    'users_24h', (SELECT count(*) FROM auth.users WHERE created_at > now() - interval '24 hours'),
    'users_7d', (SELECT count(*) FROM auth.users WHERE created_at > now() - interval '7 days'),
    'users_30d', (SELECT count(*) FROM auth.users WHERE created_at > now() - interval '30 days'),
    'online_now', (SELECT count(*) FROM public.profiles WHERE last_seen_at > now() - interval '5 minutes'),
    'active_24h', (SELECT count(DISTINCT u.id) FROM auth.users u LEFT JOIN public.profiles p ON p.user_id = u.id
                   WHERE u.last_sign_in_at > now() - interval '24 hours' OR p.last_seen_at > now() - interval '24 hours'),
    'active_7d', (SELECT count(DISTINCT u.id) FROM auth.users u LEFT JOIN public.profiles p ON p.user_id = u.id
                  WHERE u.last_sign_in_at > now() - interval '7 days' OR p.last_seen_at > now() - interval '7 days'),
    'unconfirmed', (SELECT count(*) FROM auth.users WHERE email_confirmed_at IS NULL),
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
                        LEFT JOIN (SELECT date_trunc('day', created_at) AS dday, count(*) AS n FROM auth.users GROUP BY 1) s ON s.dday = g.d),
    'languages', (SELECT coalesce(jsonb_agg(jsonb_build_object('k', k, 'n', n) ORDER BY n DESC), '[]'::jsonb) FROM (
                   SELECT coalesce(language,'unknown') AS k, count(*) AS n FROM public.profiles GROUP BY 1 ORDER BY 2 DESC LIMIT 25) x),
    'timezones', (SELECT coalesce(jsonb_agg(jsonb_build_object('k', k, 'n', n) ORDER BY n DESC), '[]'::jsonb) FROM (
                   SELECT coalesce(timezone,'unknown') AS k, count(*) AS n FROM public.profiles GROUP BY 1 ORDER BY 2 DESC LIMIT 25) x),
    'platforms', (SELECT coalesce(jsonb_agg(jsonb_build_object('k', k, 'n', n) ORDER BY n DESC), '[]'::jsonb) FROM (
                   SELECT coalesce(platform,'unknown') AS k, count(*) AS n FROM public.profiles GROUP BY 1 ORDER BY 2 DESC LIMIT 10) x),
    'live_cameras', (SELECT coalesce(jsonb_agg(jsonb_build_object(
                        'room', h.room_name, 'owner', u.email, 'network', h.network_type, 'quality', h.network_quality,
                        'battery', h.battery_level, 'streaming', h.stream_active, 'last', h.last_heartbeat) ORDER BY h.last_heartbeat DESC), '[]'::jsonb)
                     FROM public.camera_heartbeats h LEFT JOIN auth.users u ON u.id = h.user_id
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
  FROM auth.users u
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

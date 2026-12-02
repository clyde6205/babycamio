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
           CASE WHEN a.user_id IS NOT NULL THEN ' — user ' || coalesce((SELECT email FROM auth.users u WHERE u.id = a.user_id), a.user_id::text) ELSE '' END,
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
    (SELECT count(*) FROM auth.users),
    (SELECT count(*) FROM auth.users WHERE created_at > now() - interval '24 hours'),
    (SELECT count(*) FROM auth.users WHERE created_at > now() - interval '7 days'),
    (SELECT count(DISTINCT u.id) FROM auth.users u LEFT JOIN public.profiles p ON p.user_id = u.id
      WHERE u.last_sign_in_at > now() - interval '24 hours' OR p.last_seen_at > now() - interval '24 hours'),
    (SELECT count(DISTINCT u.id) FROM auth.users u LEFT JOIN public.profiles p ON p.user_id = u.id
      WHERE u.last_sign_in_at > now() - interval '7 days' OR p.last_seen_at > now() - interval '7 days'),
    (SELECT count(*) FROM public.subscriptions WHERE plan = 'pro' AND status IN ('active','trialing') AND (current_period_end IS NULL OR current_period_end > now())),
    (SELECT count(*) FROM public.rooms),
    (SELECT count(*) FROM public.camera_heartbeats WHERE last_heartbeat > now() - interval '24 hours'),
    (SELECT count(*) FROM public.recordings),
    (SELECT round(coalesce(sum((metadata->>'size')::bigint),0) / 1e6) FROM storage.objects),
    (SELECT count(*) FROM public.shared_access WHERE is_active),
    (SELECT count(*) FROM auth.users WHERE email_confirmed_at IS NULL),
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

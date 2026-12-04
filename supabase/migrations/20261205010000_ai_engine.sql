-- BabyCam.io AI Engine 🚂
-- Always-on monitoring and self-repair inside the database (pg_cron + pg_net), plus a
-- daily AI engineer session (Claude) that reads this queue, ships tested fixes and
-- SEO/growth upgrades, and records what it did. Founder sees everything in Admin →
-- AI Engine and by email (daily report, instant alerts for critical problems).
-- Minor fixes are automatic; anything marked "major" waits for founder approval.

CREATE TABLE IF NOT EXISTS public.engine_settings (
  id int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  enabled boolean NOT NULL DEFAULT true,
  autofix boolean NOT NULL DEFAULT true,
  instant_alerts boolean NOT NULL DEFAULT true,
  site_url text NOT NULL DEFAULT 'https://babycam.io',
  api_url text NOT NULL DEFAULT 'https://ztzplsvrmtvdjykxffyj.supabase.co',
  api_key text NOT NULL DEFAULT 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inp0enBsc3ZybXR2ZGp5a3hmZnlqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzE2MjM1NDQsImV4cCI6MjA4NzE5OTU0NH0.IHJYKn1iTsbdyiBcW6wC0AlqUalp3AF23tezz6rw3OY',
  languages text[] NOT NULL DEFAULT ARRAY['af','am','ar','as','az','be','bg','bn','bs','ca','ceb','ckb','cs','cy','da','de','el','en','eo','es','et','eu','fa','fi','fr','fy','ga','gd','gl','gu','ha','haw','he','hi','hil','hr','ht','hu','hy','id','ig','ilo','is','it','ja','jv','ka','kk','km','kn','ko','ku','ky','lb','lo','lt','lv','mg','mi','mk','ml','mn','mr','ms','mt','my','nb','ne','nl','ny','om','or','pa','pl','ps','pt','qu','ro','ru','rw','sd','si','sk','sl','sm','sn','so','sq','sr','st','su','sv','sw','ta','te','tg','th','ti','tk','tl','tr','tt','ug','uk','ur','uz','vi','xh','yi','yo','zh','zh-Hant','zu'],
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.engine_settings (id) VALUES (1) ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS public.engine_issues (
  id bigserial PRIMARY KEY,
  source text NOT NULL,
  severity text NOT NULL CHECK (severity IN ('critical','error','warning','info')),
  title text NOT NULL,
  detail text,
  fingerprint text NOT NULL,
  count integer NOT NULL DEFAULT 1,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','auto_fixed','resolved','ignored')),
  auto_fix text,
  first_seen timestamptz NOT NULL DEFAULT now(),
  last_seen timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz,
  notified_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS engine_issues_open_fp ON public.engine_issues (fingerprint) WHERE status = 'open';
CREATE INDEX IF NOT EXISTS engine_issues_recent ON public.engine_issues (last_seen DESC);

CREATE TABLE IF NOT EXISTS public.engine_proposals (
  id bigserial PRIMARY KEY,
  kind text NOT NULL DEFAULT 'engineering' CHECK (kind IN ('engineering','seo','growth','content','config','support')),
  impact text NOT NULL DEFAULT 'minor' CHECK (impact IN ('minor','major')),
  title text NOT NULL,
  rationale text,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  status text NOT NULL DEFAULT 'proposed' CHECK (status IN ('proposed','approved','rejected','auto_applied','shipped')),
  work_status text CHECK (work_status IN ('queued','in_progress','shipped','failed')),
  result jsonb,
  created_by text NOT NULL DEFAULT 'engine',
  fingerprint text,
  created_at timestamptz NOT NULL DEFAULT now(),
  decided_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS engine_proposals_fp ON public.engine_proposals (fingerprint) WHERE fingerprint IS NOT NULL AND status IN ('proposed','approved');

CREATE TABLE IF NOT EXISTS public.engine_memory (
  id bigserial PRIMARY KEY,
  kind text NOT NULL DEFAULT 'rule' CHECK (kind IN ('rule','note','fact')),
  topic text,
  text text NOT NULL,
  source text NOT NULL DEFAULT 'founder' CHECK (source IN ('founder','engine')),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.engine_runs (
  id bigserial PRIMARY KEY,
  job text NOT NULL,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  ok boolean,
  summary jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS engine_runs_recent ON public.engine_runs (job, started_at DESC);

CREATE TABLE IF NOT EXISTS public.engine_probes (
  id bigserial PRIMARY KEY,
  name text NOT NULL,
  url text NOT NULL,
  expect int[] NOT NULL DEFAULT ARRAY[200],
  critical boolean NOT NULL DEFAULT false,
  request_id bigint,
  created_at timestamptz NOT NULL DEFAULT now(),
  checked_at timestamptz,
  status_code int,
  ok boolean,
  error text
);
CREATE INDEX IF NOT EXISTS engine_probes_pending ON public.engine_probes (checked_at) WHERE checked_at IS NULL;

CREATE TABLE IF NOT EXISTS public.engine_reports (
  id bigserial PRIMARY KEY,
  author text NOT NULL DEFAULT 'engine' CHECK (author IN ('engine','engineer')),
  title text NOT NULL,
  body text NOT NULL,
  metrics jsonb NOT NULL DEFAULT '{}'::jsonb,
  emailed boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['engine_settings','engine_issues','engine_proposals','engine_memory','engine_runs','engine_probes','engine_reports'] LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM anon, authenticated', t);
  END LOOP;
END $$;

-- ── Core helpers ───────────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION public.engine_issue(_source text, _severity text, _title text, _detail text, _fp text)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE iid bigint; s public.engine_settings;
BEGIN
  SELECT * INTO s FROM public.engine_settings WHERE id = 1;
  INSERT INTO public.engine_issues (source, severity, title, detail, fingerprint)
  VALUES (_source, _severity, left(_title, 300), left(_detail, 4000), _fp)
  ON CONFLICT (fingerprint) WHERE status = 'open'
  DO UPDATE SET count = public.engine_issues.count + 1, last_seen = now(), detail = EXCLUDED.detail,
                severity = EXCLUDED.severity
  RETURNING id INTO iid;
  -- Critical problems are emailed at once (one email per open issue).
  IF _severity = 'critical' AND s.instant_alerts THEN
    PERFORM public.engine_alert(iid);
  END IF;
  RETURN iid;
END $$;

CREATE OR REPLACE FUNCTION public.engine_alert(_issue_id bigint)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE i public.engine_issues;
BEGIN
  SELECT * INTO i FROM public.engine_issues WHERE id = _issue_id AND notified_at IS NULL;
  IF NOT FOUND THEN RETURN; END IF;
  PERFORM public.ops_send_email(
    '🚂 BabyCam.io ALERT: ' || i.title,
    format(E'The BabyCam AI Engine found a critical problem.\n\n%s\n\n%s\n\nFirst seen: %s (Manila)\nThe engine keeps checking every 5 minutes and will tell you when it clears.\n\nAI Engine: %s/admin',
      i.title, coalesce(i.detail, ''), to_char(i.first_seen AT TIME ZONE 'Asia/Manila', 'Mon DD HH24:MI'),
      (SELECT site_url FROM public.engine_settings WHERE id = 1)));
  UPDATE public.engine_issues SET notified_at = now() WHERE id = _issue_id;
END $$;

-- Clears an open issue when its check passes again; tells the founder if he was alerted.
CREATE OR REPLACE FUNCTION public.engine_clear(_fp text, _note text DEFAULT 'Check passed again')
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE i public.engine_issues;
BEGIN
  UPDATE public.engine_issues SET status = 'resolved', resolved_at = now(), auto_fix = coalesce(auto_fix, _note)
  WHERE fingerprint = _fp AND status = 'open' RETURNING * INTO i;
  IF FOUND AND i.notified_at IS NOT NULL THEN
    PERFORM public.ops_send_email('🚂 BabyCam.io: resolved — ' || i.title,
      format(E'Good news: "%s" is working again (%s).\nIt was open for %s minutes.', i.title, _note,
        round(extract(epoch FROM now() - i.first_seen) / 60)));
  END IF;
END $$;

CREATE OR REPLACE FUNCTION public.engine_propose(_kind text, _impact text, _title text, _rationale text, _payload jsonb, _fp text, _by text DEFAULT 'engine')
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE pid bigint;
BEGIN
  SELECT id INTO pid FROM public.engine_proposals WHERE fingerprint = _fp AND status IN ('proposed','approved');
  IF pid IS NOT NULL THEN RETURN pid; END IF;
  INSERT INTO public.engine_proposals (kind, impact, title, rationale, payload, fingerprint, created_by,
    status, work_status)
  VALUES (_kind, _impact, left(_title, 300), _rationale, coalesce(_payload, '{}'::jsonb), _fp, _by,
    CASE WHEN _impact = 'minor' THEN 'approved' ELSE 'proposed' END,
    CASE WHEN _impact = 'minor' THEN 'queued' END)
  RETURNING id INTO pid;
  RETURN pid;
END $$;

-- ── Probes: live pages and services checked from the database ──────────────
CREATE OR REPLACE FUNCTION public.engine_launch_probes()
RETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, net AS $$
DECLARE s public.engine_settings; n int := 0; p record; rid bigint; slot int; lang text;
BEGIN
  SELECT * INTO s FROM public.engine_settings WHERE id = 1;
  FOR p IN
    SELECT * FROM (VALUES
      ('Home page', s.site_url || '/', ARRAY[200], true),
      ('Install page', s.site_url || '/install', ARRAY[200], true),
      ('Pricing page', s.site_url || '/pricing', ARRAY[200], false),
      ('Sign-in page', s.site_url || '/login', ARRAY[200], true),
      ('Sitemap', s.site_url || '/sitemap.xml', ARRAY[200], false),
      ('robots.txt', s.site_url || '/robots.txt', ARRAY[200], false),
      ('App manifest', s.site_url || '/manifest.webmanifest', ARRAY[200], false),
      ('Accounts service', s.api_url || '/auth/v1/health', ARRAY[200], true)
    ) AS v(name, url, expect, critical)
  LOOP
    SELECT net.http_get(url := p.url,
      headers := CASE WHEN p.url LIKE s.api_url || '%' THEN jsonb_build_object('apikey', s.api_key) ELSE '{}'::jsonb END,
      timeout_milliseconds := 15000) INTO rid;
    INSERT INTO public.engine_probes (name, url, expect, critical, request_id) VALUES (p.name, p.url, p.expect, p.critical, rid);
    n := n + 1;
  END LOOP;
  -- Live streaming token service: an empty request must be refused with 400, not crash.
  SELECT net.http_post(url := s.api_url || '/functions/v1/livekit-token', body := '{}'::jsonb,
    headers := jsonb_build_object('apikey', s.api_key, 'Authorization', 'Bearer ' || s.api_key, 'Content-Type', 'application/json'),
    timeout_milliseconds := 15000) INTO rid;
  INSERT INTO public.engine_probes (name, url, expect, critical, request_id)
  VALUES ('Live video token service', s.api_url || '/functions/v1/livekit-token', ARRAY[400], true, rid);
  n := n + 1;
  -- Rotate through every language landing page (2 per run → all languages twice a day).
  slot := (extract(epoch FROM now())::bigint / 300) % greatest(array_length(s.languages, 1), 1);
  FOREACH lang IN ARRAY ARRAY[s.languages[slot + 1], s.languages[((slot + 57) % array_length(s.languages, 1)) + 1]] LOOP
    IF lang IS NULL THEN CONTINUE; END IF;
    SELECT net.http_get(url := s.site_url || '/' || lang || '/', timeout_milliseconds := 15000) INTO rid;
    INSERT INTO public.engine_probes (name, url, expect, critical, request_id)
    VALUES ('Language page /' || lang || '/', s.site_url || '/' || lang || '/', ARRAY[200], false, rid);
    n := n + 1;
  END LOOP;
  RETURN n;
END $$;

CREATE OR REPLACE FUNCTION public.engine_check_probes()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, net AS $$
DECLARE p record; got boolean; code int; tout boolean; emsg text; ok_n int := 0; bad_n int := 0; fp text;
BEGIN
  FOR p IN SELECT * FROM public.engine_probes WHERE checked_at IS NULL AND created_at < now() - interval '20 seconds' ORDER BY id LOOP
    got := false; code := NULL; tout := NULL; emsg := NULL;
    SELECT true, status_code, timed_out, error_msg INTO got, code, tout, emsg FROM net._http_response WHERE id = p.request_id;
    got := coalesce(got, false);
    IF NOT got AND p.created_at > now() - interval '3 minutes' THEN CONTINUE; END IF;
    fp := 'probe:' || p.name;
    IF got AND code = ANY (p.expect) THEN
      UPDATE public.engine_probes SET checked_at = now(), status_code = code, ok = true WHERE id = p.id;
      PERFORM public.engine_clear(fp, 'answered ' || code);
      ok_n := ok_n + 1;
    ELSE
      UPDATE public.engine_probes SET checked_at = now(), status_code = code, ok = false,
        error = coalesce(emsg, CASE WHEN tout THEN 'timed out' WHEN NOT got THEN 'no answer' END) WHERE id = p.id;
      -- One failure can be a blip; two failures in a row raise the issue.
      IF (SELECT count(*) FROM (SELECT ok FROM public.engine_probes WHERE name = p.name AND checked_at IS NOT NULL ORDER BY id DESC LIMIT 2) x WHERE ok = false) >= 2 THEN
        PERFORM public.engine_issue('probe', CASE WHEN p.critical THEN 'critical' ELSE 'error' END,
          p.name || ' is not working',
          format('%s answered %s (expected %s)%s', p.url, coalesce(code::text, 'nothing'), array_to_string(p.expect, ' or '),
            CASE WHEN emsg IS NOT NULL THEN ' — ' || emsg ELSE '' END), fp);
      END IF;
      bad_n := bad_n + 1;
    END IF;
  END LOOP;
  DELETE FROM public.engine_probes WHERE created_at < now() - interval '14 days';
  RETURN jsonb_build_object('ok', ok_n, 'failed', bad_n);
END $$;

-- ── Data and app health checks (with safe automatic fixes) ─────────────────
CREATE OR REPLACE FUNCTION public.engine_check_app()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth AS $$
DECLARE s public.engine_settings; fixed int := 0; n int; errs int; unconf int; signups int; top text;
BEGIN
  SELECT * INTO s FROM public.engine_settings WHERE id = 1;

  -- 1. Cameras shown "Live" whose phone stopped reporting: mark them offline so
  --    viewers and the dashboard are not misled.
  IF s.autofix THEN
    WITH stale AS (
      UPDATE public.rooms r SET is_active = false
      WHERE r.is_active AND r.updated_at < now() - interval '30 minutes'
        AND NOT EXISTS (SELECT 1 FROM public.camera_heartbeats h WHERE h.room_name = r.room_name AND h.last_heartbeat > now() - interval '30 minutes')
      RETURNING 1)
    SELECT count(*) INTO n FROM stale;
    IF n > 0 THEN
      INSERT INTO public.engine_issues (source, severity, title, detail, fingerprint, status, auto_fix, resolved_at)
      VALUES ('data', 'info', format('%s camera(s) stuck as "Live" set to offline', n),
        'Their phones stopped reporting for 30+ minutes.', 'autofix:stale-live:' || now()::date || ':' || extract(hour FROM now()),
        'auto_fixed', 'Marked offline automatically', now())
      ON CONFLICT DO NOTHING;
      fixed := fixed + n;
    END IF;
  END IF;

  -- 1b. Camera phones that stopped sending heartbeats: mark them disconnected and log
  --     a disconnect event (replaces the old 2-minute edge job, which needed a key).
  IF s.autofix THEN
    WITH gone AS (
      UPDATE public.camera_heartbeats SET status = 'disconnected', stream_active = false
      WHERE last_heartbeat < now() - interval '3 minutes' AND status IS DISTINCT FROM 'disconnected'
      RETURNING user_id, room_name)
    , logged AS (
      INSERT INTO public.sleep_events (user_id, room_name, event_type)
      SELECT user_id, room_name, 'disconnect' FROM gone WHERE user_id IS NOT NULL AND room_name IS NOT NULL RETURNING 1)
    SELECT count(*) INTO n FROM logged;
    fixed := fixed + coalesce(n, 0);
  END IF;

  -- 2. Error spikes reported by the app (crashes, failed streams, user reports).
  SELECT coalesce(sum(occurrences), 0) INTO errs FROM public.ops_alerts
  WHERE last_seen_at > now() - interval '1 hour' AND kind NOT IN ('test','user_report','suggestion');
  SELECT string_agg(format('• [%s] %s ×%s', kind, left(message, 160), occurrences), E'\n')
  INTO top FROM (SELECT kind, message, occurrences FROM public.ops_alerts
    WHERE last_seen_at > now() - interval '1 hour' AND kind NOT IN ('test','user_report','suggestion')
    ORDER BY occurrences DESC LIMIT 5) t;
  IF errs >= 25 THEN
    PERFORM public.engine_issue('errors', CASE WHEN errs >= 100 THEN 'critical' ELSE 'error' END,
      format('%s app errors in the last hour', errs), top, 'errors:spike');
  ELSIF errs < 5 THEN
    PERFORM public.engine_clear('errors:spike', 'error rate back to normal');
  END IF;

  -- 3. Sign-ups that never confirm their email (lost customers).
  SELECT count(*) FILTER (WHERE email_confirmed_at IS NULL), count(*) INTO unconf, signups
  FROM auth.users WHERE created_at > now() - interval '7 days';
  IF signups >= 3 AND unconf::numeric / signups > 0.5 THEN
    PERFORM public.engine_issue('growth', 'warning', format('%s of %s new sign-ups this week never confirmed their email', unconf, signups),
      'People are signing up but not getting in. The confirmation email may be going to spam or not arriving.', 'growth:unconfirmed');
    PERFORM public.engine_propose('config', 'major', 'Send sign-up confirmation emails through Resend from @babycam.io',
      'Confirmation emails from the default sender often land in spam. Sending them through your Resend account from babycam.io improves delivery.',
      jsonb_build_object('unconfirmed', unconf, 'signups', signups), 'config:auth-smtp');
  ELSE
    PERFORM public.engine_clear('growth:unconfirmed', 'confirmations look normal');
  END IF;

  -- 4. Pro subscriptions ending in the next 3 days (revenue at risk).
  SELECT count(*) INTO n FROM public.subscriptions
  WHERE plan = 'pro' AND status IN ('active','trialing') AND coalesce(cancel_at_period_end, false)
    AND current_period_end BETWEEN now() AND now() + interval '3 days';
  IF n > 0 THEN
    PERFORM public.engine_issue('growth', 'info', format('%s Pro subscription(s) end within 3 days', n),
      'They are set to cancel. A reminder email could keep them.', 'growth:pro-ending');
  END IF;

  RETURN jsonb_build_object('autofixed', fixed, 'errors_last_hour', errs);
END $$;

-- ── SEO: tell search engines about every page (IndexNow → Bing, Yandex, Seznam, Naver…) ──
CREATE OR REPLACE FUNCTION public.engine_seo_ping()
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, net AS $$
DECLARE s public.engine_settings; urls jsonb; rid bigint;
BEGIN
  SELECT * INTO s FROM public.engine_settings WHERE id = 1;
  SELECT jsonb_agg(u) INTO urls FROM (
    SELECT s.site_url || '/' AS u
    UNION ALL SELECT s.site_url || p FROM unnest(ARRAY['/install','/pricing','/login','/signup','/terms','/privacy','/troubleshoot']) p
    UNION ALL SELECT s.site_url || '/' || l || '/' FROM unnest(s.languages) l) x;
  SELECT net.http_post(url := 'https://api.indexnow.org/indexnow',
    body := jsonb_build_object('host', regexp_replace(s.site_url, '^https?://', ''), 'key', 'b4bycam10a7f3c2e9d4b8e6f1a0c5d7e',
      'keyLocation', s.site_url || '/b4bycam10a7f3c2e9d4b8e6f1a0c5d7e.txt', 'urlList', urls),
    headers := '{"Content-Type":"application/json"}'::jsonb, timeout_milliseconds := 20000) INTO rid;
  INSERT INTO public.engine_runs (job, finished_at, ok, summary)
  VALUES ('seo_ping', now(), true, jsonb_build_object('urls', jsonb_array_length(urls), 'request_id', rid));
  RETURN rid;
END $$;

-- ── The 5-minute heartbeat of the engine ───────────────────────────────────
CREATE OR REPLACE FUNCTION public.engine_tick()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE rid bigint; out jsonb := '{}'::jsonb; launched int;
BEGIN
  IF NOT (SELECT enabled FROM public.engine_settings WHERE id = 1) THEN RETURN '{"enabled":false}'; END IF;
  INSERT INTO public.engine_runs (job) VALUES ('tick') RETURNING id INTO rid;
  BEGIN
    out := out || jsonb_build_object('probes', public.engine_check_probes());
    launched := public.engine_launch_probes();
    out := out || jsonb_build_object('launched', launched, 'app', public.engine_check_app());
    UPDATE public.engine_runs SET finished_at = now(), ok = true, summary = out WHERE id = rid;
  EXCEPTION WHEN OTHERS THEN
    UPDATE public.engine_runs SET finished_at = now(), ok = false, summary = jsonb_build_object('error', SQLERRM) WHERE id = rid;
    PERFORM public.engine_issue('engine', 'error', 'The AI Engine check itself failed', SQLERRM, 'engine:tick-failed');
  END;
  DELETE FROM public.engine_runs WHERE job = 'tick' AND started_at < now() - interval '14 days';
  RETURN out;
END $$;

-- ── Daily founder report (08:00 Manila) ────────────────────────────────────
CREATE OR REPLACE FUNCTION public.engine_daily_report(_send boolean DEFAULT true)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth, storage AS $$
DECLARE body text; m jsonb; issues text; fixes text; waiting text; shipped text; uptime text; eng text; rid bigint;
BEGIN
  SELECT jsonb_build_object(
    'users', (SELECT count(*) FROM auth.users),
    'signups_24h', (SELECT count(*) FROM auth.users WHERE created_at > now() - interval '24 hours'),
    'signups_7d', (SELECT count(*) FROM auth.users WHERE created_at > now() - interval '7 days'),
    'active_24h', (SELECT count(DISTINCT u.id) FROM auth.users u LEFT JOIN public.profiles p ON p.user_id = u.id
                   WHERE u.last_sign_in_at > now() - interval '24 hours' OR p.last_seen_at > now() - interval '24 hours'),
    'pro', (SELECT count(*) FROM public.subscriptions WHERE plan = 'pro' AND status IN ('active','trialing') AND (current_period_end IS NULL OR current_period_end > now())),
    'cameras_24h', (SELECT count(*) FROM public.camera_heartbeats WHERE last_heartbeat > now() - interval '24 hours'),
    'shares_active', (SELECT count(*) FROM public.shared_access WHERE is_active),
    'problem_reports_24h', (SELECT coalesce(sum(occurrences), 0) FROM public.ops_alerts WHERE last_seen_at > now() - interval '24 hours' AND kind <> 'test'),
    'suggestions_24h', (SELECT count(*) FROM public.ops_alerts WHERE created_at > now() - interval '24 hours' AND kind IN ('user_report','suggestion')),
    'probe_checks_24h', (SELECT count(*) FROM public.engine_probes WHERE checked_at > now() - interval '24 hours'),
    'probe_failures_24h', (SELECT count(*) FROM public.engine_probes WHERE checked_at > now() - interval '24 hours' AND NOT ok)
  ) INTO m;
  uptime := CASE WHEN (m->>'probe_checks_24h')::int = 0 THEN 'not measured yet'
    ELSE round(100 - 100.0 * (m->>'probe_failures_24h')::int / (m->>'probe_checks_24h')::int, 2)::text || '% of ' || (m->>'probe_checks_24h') || ' checks passed' END;
  SELECT string_agg(format('• [%s] %s%s', severity, title, CASE WHEN count > 1 THEN ' ×' || count ELSE '' END), E'\n' ORDER BY array_position(ARRAY['critical','error','warning','info'], severity), last_seen DESC)
    INTO issues FROM public.engine_issues WHERE status = 'open';
  SELECT string_agg('• ' || title || coalesce(' — ' || auto_fix, ''), E'\n') INTO fixes
    FROM public.engine_issues WHERE status IN ('auto_fixed','resolved') AND coalesce(resolved_at, last_seen) > now() - interval '24 hours';
  SELECT string_agg(format('• #%s %s', id, title), E'\n') INTO waiting FROM public.engine_proposals WHERE status = 'proposed';
  SELECT string_agg(format('• %s%s', title, coalesce(' (' || (result->>'commit') || ')', '')), E'\n') INTO shipped
    FROM public.engine_proposals WHERE status IN ('shipped','auto_applied') AND coalesce(decided_at, created_at) > now() - interval '24 hours';
  SELECT r.body INTO eng FROM public.engine_reports r WHERE r.author = 'engineer' AND r.created_at > now() - interval '24 hours' ORDER BY r.id DESC LIMIT 1;

  body := format(E'Good morning! Here is your BabyCam.io AI Engine report.\n\n'
    'CUSTOMERS\nUsers: %s (+%s today, +%s this week) · active today: %s · Pro: %s\nCameras live today: %s · active share links: %s\n\n'
    'HEALTH\nUptime: %s\nProblem reports from the app: %s · messages from customers: %s\n\n'
    'NEEDS YOUR DECISION (Admin → AI Engine)\n%s\n\n'
    'OPEN ISSUES\n%s\n\n'
    'FIXED / UPGRADED IN THE LAST 24 HOURS\n%s\n%s\n\n'
    '%s'
    'Open the AI Engine: %s/admin',
    m->>'users', m->>'signups_24h', m->>'signups_7d', m->>'active_24h', m->>'pro', m->>'cameras_24h', m->>'shares_active',
    uptime, m->>'problem_reports_24h', m->>'suggestions_24h',
    coalesce(waiting, 'Nothing — all clear.'),
    coalesce(issues, 'None.'),
    coalesce(fixes, ''), coalesce(shipped, CASE WHEN fixes IS NULL THEN 'Nothing needed fixing.' ELSE '' END),
    CASE WHEN eng IS NOT NULL THEN E'AI ENGINEER NOTES\n' || eng || E'\n\n' ELSE '' END,
    (SELECT site_url FROM public.engine_settings WHERE id = 1));
  INSERT INTO public.engine_reports (author, title, body, metrics, emailed)
  VALUES ('engine', 'Daily report — ' || to_char(now() AT TIME ZONE 'Asia/Manila', 'Mon DD'), body, m, _send)
  RETURNING id INTO rid;
  IF _send THEN
    PERFORM public.ops_send_email('🚂 BabyCam.io daily report — ' || to_char(now() AT TIME ZONE 'Asia/Manila', 'Mon DD'), body);
  END IF;
  RETURN rid;
END $$;

-- ── Founder controls (Admin → AI Engine) ───────────────────────────────────
CREATE OR REPLACE FUNCTION public.founder_engine_overview()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.assert_founder();
  RETURN jsonb_build_object(
    'settings', (SELECT to_jsonb(s) - 'api_key' - 'languages' FROM public.engine_settings s WHERE id = 1),
    'last_tick', (SELECT to_jsonb(r) FROM public.engine_runs r WHERE job = 'tick' ORDER BY id DESC LIMIT 1),
    'last_engineer', (SELECT to_jsonb(r) FROM public.engine_reports r WHERE author = 'engineer' ORDER BY id DESC LIMIT 1),
    'last_seo', (SELECT to_jsonb(r) FROM public.engine_runs r WHERE job = 'seo_ping' ORDER BY id DESC LIMIT 1),
    'probes', (SELECT coalesce(jsonb_agg(x ORDER BY x->>'name'), '[]') FROM (
       SELECT DISTINCT ON (name) jsonb_build_object('name', name, 'ok', ok, 'status', status_code, 'at', checked_at, 'url', url, 'error', error) x, name
       FROM public.engine_probes WHERE checked_at IS NOT NULL AND name NOT LIKE 'Language page%' ORDER BY name, id DESC) y),
    'languages_ok', (SELECT count(DISTINCT name) FROM public.engine_probes WHERE name LIKE 'Language page%' AND ok AND checked_at > now() - interval '24 hours'),
    'languages_failing', (SELECT coalesce(jsonb_agg(DISTINCT name), '[]') FROM public.engine_probes WHERE name LIKE 'Language page%' AND NOT ok AND checked_at > now() - interval '24 hours'),
    'uptime_24h', (SELECT CASE WHEN count(*) = 0 THEN null ELSE round(100.0 * count(*) FILTER (WHERE ok) / count(*), 2) END FROM public.engine_probes WHERE checked_at > now() - interval '24 hours'),
    'issues', (SELECT coalesce(jsonb_agg(to_jsonb(i) ORDER BY (i.status = 'open') DESC, array_position(ARRAY['critical','error','warning','info'], i.severity), i.last_seen DESC), '[]')
       FROM (SELECT * FROM public.engine_issues WHERE status = 'open' OR last_seen > now() - interval '7 days' ORDER BY last_seen DESC LIMIT 60) i),
    'proposals', (SELECT coalesce(jsonb_agg(to_jsonb(p) ORDER BY (p.status = 'proposed') DESC, p.id DESC), '[]')
       FROM (SELECT * FROM public.engine_proposals ORDER BY id DESC LIMIT 60) p),
    'memory', (SELECT coalesce(jsonb_agg(to_jsonb(m) ORDER BY m.id DESC), '[]') FROM public.engine_memory m WHERE active),
    'reports', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', id, 'author', author, 'title', title, 'body', body, 'created_at', created_at) ORDER BY id DESC), '[]')
       FROM (SELECT * FROM public.engine_reports ORDER BY id DESC LIMIT 14) r),
    'support_messages', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'message', message, 'context', context, 'at', created_at) ORDER BY id DESC), '[]')
       FROM (SELECT * FROM public.ops_alerts WHERE kind IN ('user_report','suggestion') ORDER BY id DESC LIMIT 30) s)
  );
END $$;

CREATE OR REPLACE FUNCTION public.founder_engine_settings(_enabled boolean, _autofix boolean, _instant_alerts boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.assert_founder();
  UPDATE public.engine_settings SET enabled = coalesce(_enabled, enabled), autofix = coalesce(_autofix, autofix),
    instant_alerts = coalesce(_instant_alerts, instant_alerts), updated_at = now() WHERE id = 1;
END $$;

CREATE OR REPLACE FUNCTION public.founder_engine_decide(_proposal_id bigint, _decision text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.assert_founder();
  IF _decision NOT IN ('approve','reject') THEN RAISE EXCEPTION 'decision must be approve or reject'; END IF;
  UPDATE public.engine_proposals
  SET status = CASE WHEN _decision = 'approve' THEN 'approved' ELSE 'rejected' END,
      work_status = CASE WHEN _decision = 'approve' THEN 'queued' ELSE work_status END,
      decided_at = now()
  WHERE id = _proposal_id AND status = 'proposed';
END $$;

CREATE OR REPLACE FUNCTION public.founder_engine_issue(_issue_id bigint, _action text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.assert_founder();
  UPDATE public.engine_issues SET status = CASE WHEN _action = 'ignore' THEN 'ignored' ELSE 'resolved' END, resolved_at = now(),
    auto_fix = coalesce(auto_fix, 'Closed by founder') WHERE id = _issue_id AND status = 'open';
END $$;

CREATE OR REPLACE FUNCTION public.founder_engine_instruct(_text text, _kind text DEFAULT 'rule')
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE mid bigint;
BEGIN
  PERFORM public.assert_founder();
  IF coalesce(trim(_text), '') = '' THEN RAISE EXCEPTION 'empty instruction'; END IF;
  INSERT INTO public.engine_memory (kind, text, source) VALUES (CASE WHEN _kind IN ('rule','note','fact') THEN _kind ELSE 'rule' END, left(_text, 2000), 'founder')
  RETURNING id INTO mid;
  RETURN mid;
END $$;

CREATE OR REPLACE FUNCTION public.founder_engine_forget(_memory_id bigint)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.assert_founder();
  UPDATE public.engine_memory SET active = false WHERE id = _memory_id;
END $$;

CREATE OR REPLACE FUNCTION public.founder_engine_run(_what text DEFAULT 'check')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM public.assert_founder();
  IF _what = 'report' THEN RETURN jsonb_build_object('report_id', public.engine_daily_report(true)); END IF;
  IF _what = 'seo' THEN RETURN jsonb_build_object('request_id', public.engine_seo_ping()); END IF;
  RETURN public.engine_tick();
END $$;

-- Lock everything down: only the scheduler (postgres) and the founder RPCs run these.
DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['engine_issue(text,text,text,text,text)','engine_alert(bigint)','engine_clear(text,text)',
    'engine_propose(text,text,text,text,jsonb,text,text)','engine_launch_probes()','engine_check_probes()','engine_check_app()',
    'engine_seo_ping()','engine_tick()','engine_daily_report(boolean)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon, authenticated', f);
  END LOOP;
  FOREACH f IN ARRAY ARRAY['founder_engine_overview()','founder_engine_settings(boolean,boolean,boolean)','founder_engine_decide(bigint,text)',
    'founder_engine_issue(bigint,text)','founder_engine_instruct(text,text)','founder_engine_forget(bigint)','founder_engine_run(text)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION public.%s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION public.%s TO authenticated', f);
  END LOOP;
END $$;

-- Starting rules the engine and the daily AI engineer always follow.
INSERT INTO public.engine_memory (kind, topic, text, source)
SELECT * FROM (VALUES
  ('rule', 'approval', 'Minor fixes and upgrades (bugs, speed, SEO tags, sitemap, translations, copy fixes, accessibility) ship automatically after tests pass. Major changes (pricing, payments, plan limits, emailing customers, deleting data, legal text, new third-party services, big redesigns) need the founder''s approval first.', 'founder'),
  ('rule', 'support', 'Support and suggestions from customers go to ceo@babycam.io and are answered promptly.', 'founder'),
  ('rule', 'honesty', 'Never claim end-to-end encryption; video is encrypted in transit. Never invent numbers, reviews or features.', 'founder')
) v(kind, topic, text, source)
WHERE NOT EXISTS (SELECT 1 FROM public.engine_memory);

-- Schedule only where email is configured (the live backend), so copies stay quiet.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron')
     AND EXISTS (SELECT 1 FROM vault.decrypted_secrets WHERE name = 'resend_api_key') THEN
    PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname IN ('engine-tick', 'engine-seo', 'engine-daily-report', 'ops-daily-report');
    PERFORM cron.schedule('engine-tick', '*/5 * * * *', 'SELECT public.engine_tick()');
    PERFORM cron.schedule('engine-seo', '17 2 * * *', 'SELECT public.engine_seo_ping()');            -- 10:17 Manila
    PERFORM cron.schedule('engine-daily-report', '0 0 * * *', 'SELECT public.engine_daily_report(true)'); -- 08:00 Manila
  END IF;
END $$;

-- The old camera-health job called an edge function with a key it is no longer
-- allowed to use; the engine now does that work every 5 minutes.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname = 'check-camera-health-every-2-min';
  END IF;
END $$;

-- House rule: no routine scheduled job runs more than once per day.
-- Crashes and errors stay automatic, but event-driven (a trigger), not polled.
--
-- Before: engine-tick every 5 minutes, ops-alert-digest every 10 minutes.
-- After : both once a day; new problem reports email the Admin immediately through a trigger
--         (rate limited to one immediate email per 10 minutes; the rest wait for the daily digest).
-- Only touches jobs that already exist, so copies of the database stay quiet.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'engine-tick') THEN
      PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname = 'engine-tick';
      PERFORM cron.schedule('engine-tick', '30 0 * * *', 'SELECT public.engine_tick()');          -- 08:30 Manila, daily
    END IF;
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'ops-alert-digest') THEN
      PERFORM cron.unschedule(jobid) FROM cron.job WHERE jobname = 'ops-alert-digest';
      PERFORM cron.schedule('ops-alert-digest', '10 0 * * *', 'SELECT public.ops_send_alert_digest()'); -- 08:10 Manila, daily
    END IF;
  END IF;
END $$;

-- Event-driven alert: a brand-new problem (a repeat is merged into its row by report_problem)
-- sends the pending digest right away, at most once per 10 minutes.
CREATE OR REPLACE FUNCTION public.ops_alert_on_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.kind <> 'test'
     AND NOT EXISTS (SELECT 1 FROM public.ops_alerts WHERE emailed_at > now() - interval '10 minutes') THEN
    PERFORM public.ops_send_alert_digest();
  END IF;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  RETURN NULL; -- never let alert delivery break the app's own error reporting
END;
$$;
REVOKE ALL ON FUNCTION public.ops_alert_on_insert() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS ops_alert_on_insert ON public.ops_alerts;
CREATE TRIGGER ops_alert_on_insert AFTER INSERT ON public.ops_alerts
FOR EACH ROW EXECUTE FUNCTION public.ops_alert_on_insert();

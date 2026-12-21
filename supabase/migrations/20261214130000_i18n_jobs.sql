CREATE TABLE IF NOT EXISTS public.i18n_source (chunk text PRIMARY KEY, strings jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS public.i18n_jobs (id bigserial PRIMARY KEY, lang text NOT NULL, lang_name text NOT NULL, chunk text NOT NULL,
  status text NOT NULL DEFAULT 'queued', attempts int NOT NULL DEFAULT 0, error text, started_at timestamptz, finished_at timestamptz, UNIQUE(lang, chunk));
ALTER TABLE public.i18n_source ENABLE ROW LEVEL SECURITY; ALTER TABLE public.i18n_jobs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.i18n_source, public.i18n_jobs FROM anon, authenticated;
CREATE OR REPLACE FUNCTION public.i18n_claim() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE j i18n_jobs;
BEGIN
  UPDATE i18n_jobs SET status='queued' WHERE status='running' AND started_at < now() - interval '4 minutes' AND attempts < 3;
  UPDATE i18n_jobs SET status='failed', error=coalesce(error,'timed out') WHERE status='running' AND started_at < now() - interval '4 minutes' AND attempts >= 3;
  SELECT * INTO j FROM i18n_jobs WHERE status='queued' ORDER BY id FOR UPDATE SKIP LOCKED LIMIT 1;
  IF j.id IS NULL THEN RETURN NULL; END IF;
  UPDATE i18n_jobs SET status='running', attempts=attempts+1, started_at=now() WHERE id=j.id;
  RETURN jsonb_build_object('id',j.id,'lang',j.lang,'lang_name',j.lang_name,'chunk',j.chunk);
END $$;
CREATE OR REPLACE FUNCTION public.i18n_finish(_id bigint, _ok boolean, _error text) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path=public AS $$
  UPDATE i18n_jobs SET status = CASE WHEN _ok THEN 'done' WHEN attempts >= 3 THEN 'failed' ELSE 'queued' END, error=_error, finished_at=now() WHERE id=_id;
$$;
REVOKE ALL ON FUNCTION public.i18n_claim(), public.i18n_finish(bigint,boolean,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.i18n_claim(), public.i18n_finish(bigint,boolean,text) TO service_role;
CREATE OR REPLACE FUNCTION public.i18n_pump() RETURNS int LANGUAGE plpgsql SECURITY DEFINER SET search_path=public, vault AS $$
DECLARE k text; n int; i int;
BEGIN
  SELECT count(*) INTO n FROM i18n_jobs WHERE status IN ('queued','running');
  IF n = 0 THEN PERFORM cron.unschedule('i18n-pump'); RETURN 0; END IF;
  SELECT decrypted_secret INTO k FROM vault.decrypted_secrets WHERE name='engine_job_key';
  FOR i IN 1..4 LOOP
    PERFORM net.http_post(url:='https://vuomcmimoufowgwgmsbb.supabase.co/functions/v1/translate-locales',
      headers:=jsonb_build_object('Content-Type','application/json','x-job-key',k),
      body:='{"action":"next"}'::jsonb, timeout_milliseconds:=150000);
  END LOOP;
  RETURN 4;
END $$;
REVOKE ALL ON FUNCTION public.i18n_pump() FROM PUBLIC, anon, authenticated;

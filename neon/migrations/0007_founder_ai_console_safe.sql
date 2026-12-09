-- Safe Neon adaptation of the Founder AI Engine console schema.
-- Background probes, email jobs, and automated code changes remain disabled until
-- their runtime is separately ported to Neon Functions and audited.
CREATE TABLE IF NOT EXISTS public.engine_settings (
 id int PRIMARY KEY DEFAULT 1 CHECK (id=1), enabled boolean NOT NULL DEFAULT false,
 autofix boolean NOT NULL DEFAULT false, instant_alerts boolean NOT NULL DEFAULT false,
 site_url text NOT NULL DEFAULT 'https://babycam.io', api_url text NOT NULL DEFAULT '',
 api_key text NOT NULL DEFAULT '', languages text[] NOT NULL DEFAULT ARRAY['en','es','fr','de','it','pt','hi','tl','ja','ko','zh','ar'],
 updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.engine_settings(id,enabled,autofix,instant_alerts,api_url,api_key)
VALUES(1,false,false,false,'','') ON CONFLICT(id) DO NOTHING;
CREATE TABLE IF NOT EXISTS public.engine_issues (
 id bigserial PRIMARY KEY, source text NOT NULL, severity text NOT NULL CHECK(severity IN('critical','error','warning','info')),
 title text NOT NULL, detail text, fingerprint text NOT NULL, count integer NOT NULL DEFAULT 1,
 status text NOT NULL DEFAULT 'open' CHECK(status IN('open','auto_fixed','resolved','ignored')),
 auto_fix text, first_seen timestamptz NOT NULL DEFAULT now(), last_seen timestamptz NOT NULL DEFAULT now(),
 resolved_at timestamptz, notified_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS engine_issues_open_fp ON public.engine_issues(fingerprint) WHERE status='open';
CREATE INDEX IF NOT EXISTS engine_issues_recent ON public.engine_issues(last_seen DESC);
CREATE TABLE IF NOT EXISTS public.engine_proposals (
 id bigserial PRIMARY KEY, kind text NOT NULL DEFAULT 'engineering' CHECK(kind IN('engineering','seo','growth','content','config','support')),
 impact text NOT NULL DEFAULT 'minor' CHECK(impact IN('minor','major')), title text NOT NULL, rationale text,
 payload jsonb NOT NULL DEFAULT '{}'::jsonb, status text NOT NULL DEFAULT 'proposed' CHECK(status IN('proposed','approved','rejected','auto_applied','shipped')),
 work_status text CHECK(work_status IN('queued','in_progress','shipped','failed')), result jsonb,
 created_by text NOT NULL DEFAULT 'engine', fingerprint text, created_at timestamptz NOT NULL DEFAULT now(), decided_at timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS engine_proposals_fp ON public.engine_proposals(fingerprint) WHERE fingerprint IS NOT NULL AND status IN('proposed','approved');
CREATE TABLE IF NOT EXISTS public.engine_memory (
 id bigserial PRIMARY KEY, kind text NOT NULL DEFAULT 'rule' CHECK(kind IN('rule','note','fact')),
 topic text, text text NOT NULL, source text NOT NULL DEFAULT 'founder' CHECK(source IN('founder','engine')),
 active boolean NOT NULL DEFAULT true, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.engine_runs (
 id bigserial PRIMARY KEY, job text NOT NULL, started_at timestamptz NOT NULL DEFAULT now(),
 finished_at timestamptz, ok boolean, summary jsonb NOT NULL DEFAULT '{}'::jsonb
);
CREATE INDEX IF NOT EXISTS engine_runs_recent ON public.engine_runs(job,started_at DESC);
CREATE TABLE IF NOT EXISTS public.engine_probes (
 id bigserial PRIMARY KEY, name text NOT NULL, url text NOT NULL, expect int[] NOT NULL DEFAULT ARRAY[200],
 critical boolean NOT NULL DEFAULT false, request_id bigint, created_at timestamptz NOT NULL DEFAULT now(),
 checked_at timestamptz, status_code int, ok boolean, error text
);
CREATE INDEX IF NOT EXISTS engine_probes_pending ON public.engine_probes(checked_at) WHERE checked_at IS NULL;
CREATE TABLE IF NOT EXISTS public.engine_reports (
 id bigserial PRIMARY KEY, author text NOT NULL DEFAULT 'engine' CHECK(author IN('engine','engineer')),
 title text NOT NULL, body text NOT NULL, metrics jsonb NOT NULL DEFAULT '{}'::jsonb,
 emailed boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.engine_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.engine_issues ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.engine_proposals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.engine_memory ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.engine_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.engine_probes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.engine_reports ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.engine_settings,public.engine_issues,public.engine_proposals,public.engine_memory,public.engine_runs,public.engine_probes,public.engine_reports FROM anon,anonymous,authenticated;

CREATE OR REPLACE FUNCTION public.founder_engine_overview()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
BEGIN
 PERFORM public.assert_founder();
 RETURN jsonb_build_object(
  'settings',(SELECT to_jsonb(s)-'api_key'-'languages' FROM public.engine_settings s WHERE id=1),
  'last_tick',(SELECT to_jsonb(r) FROM public.engine_runs r WHERE job='tick' ORDER BY id DESC LIMIT 1),
  'last_engineer',(SELECT to_jsonb(r) FROM public.engine_reports r WHERE author='engineer' ORDER BY id DESC LIMIT 1),
  'last_seo',(SELECT to_jsonb(r) FROM public.engine_runs r WHERE job='seo_ping' ORDER BY id DESC LIMIT 1),
  'probes',(SELECT coalesce(jsonb_agg(x ORDER BY x->>'name'),'[]') FROM (
   SELECT DISTINCT ON(name) jsonb_build_object('name',name,'ok',ok,'status',status_code,'at',checked_at,'url',url,'error',error) x,name
   FROM public.engine_probes WHERE checked_at IS NOT NULL AND name NOT LIKE 'Language page%' ORDER BY name,id DESC) y),
  'languages_ok',(SELECT count(DISTINCT name) FROM public.engine_probes WHERE name LIKE 'Language page%' AND ok AND checked_at>now()-interval '24 hours'),
  'languages_failing',(SELECT coalesce(jsonb_agg(DISTINCT name),'[]') FROM public.engine_probes WHERE name LIKE 'Language page%' AND NOT ok AND checked_at>now()-interval '24 hours'),
  'uptime_24h',(SELECT CASE WHEN count(*)=0 THEN null ELSE round(100.0*count(*) FILTER(WHERE ok)/count(*),2) END FROM public.engine_probes WHERE checked_at>now()-interval '24 hours'),
  'issues',(SELECT coalesce(jsonb_agg(to_jsonb(i) ORDER BY (i.status='open') DESC,array_position(ARRAY['critical','error','warning','info'],i.severity),i.last_seen DESC),'[]') FROM (SELECT * FROM public.engine_issues WHERE status='open' OR last_seen>now()-interval '7 days' ORDER BY last_seen DESC LIMIT 60) i),
  'proposals',(SELECT coalesce(jsonb_agg(to_jsonb(p) ORDER BY (p.status='proposed') DESC,p.id DESC),'[]') FROM (SELECT * FROM public.engine_proposals ORDER BY id DESC LIMIT 60) p),
  'memory',(SELECT coalesce(jsonb_agg(to_jsonb(m) ORDER BY m.id DESC),'[]') FROM public.engine_memory m WHERE active),
  'reports',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'author',author,'title',title,'body',body,'created_at',created_at) ORDER BY id DESC),'[]') FROM (SELECT * FROM public.engine_reports ORDER BY id DESC LIMIT 14) r),
  'support_messages',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'kind',kind,'message',message,'context',context,'at',created_at) ORDER BY id DESC),'[]') FROM (SELECT * FROM public.ops_alerts WHERE kind IN('user_report','suggestion') ORDER BY id DESC LIMIT 30) s),
  'runtime_ready',false
 );
END $$;
CREATE OR REPLACE FUNCTION public.founder_engine_settings(_enabled boolean,_autofix boolean,_instant_alerts boolean)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 PERFORM public.assert_founder();
 IF coalesce(_enabled,false) OR coalesce(_autofix,false) THEN
  RAISE EXCEPTION 'AI background runtime is not yet migrated to Neon Functions; engine and auto-fix remain disabled.';
 END IF;
 UPDATE public.engine_settings SET enabled=false,autofix=false,instant_alerts=coalesce(_instant_alerts,instant_alerts),updated_at=now() WHERE id=1;
END $$;
CREATE OR REPLACE FUNCTION public.founder_engine_decide(_proposal_id bigint,_decision text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 PERFORM public.assert_founder();
 IF _decision NOT IN('approve','reject') THEN RAISE EXCEPTION 'decision must be approve or reject'; END IF;
 UPDATE public.engine_proposals SET status=CASE WHEN _decision='approve' THEN 'approved' ELSE 'rejected' END,
 work_status=CASE WHEN _decision='approve' THEN 'queued' ELSE work_status END,decided_at=now()
 WHERE id=_proposal_id AND status='proposed';
END $$;
CREATE OR REPLACE FUNCTION public.founder_engine_issue(_issue_id bigint,_action text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 PERFORM public.assert_founder();
 UPDATE public.engine_issues SET status=CASE WHEN _action='ignore' THEN 'ignored' ELSE 'resolved' END,
 resolved_at=now(),auto_fix=coalesce(auto_fix,'Closed by founder') WHERE id=_issue_id AND status='open';
END $$;
CREATE OR REPLACE FUNCTION public.founder_engine_instruct(_text text,_kind text DEFAULT 'rule')
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE mid bigint;
BEGIN
 PERFORM public.assert_founder();
 IF coalesce(trim(_text),'')='' THEN RAISE EXCEPTION 'empty instruction'; END IF;
 INSERT INTO public.engine_memory(kind,text,source) VALUES(CASE WHEN _kind IN('rule','note','fact') THEN _kind ELSE 'rule' END,left(_text,2000),'founder') RETURNING id INTO mid;
 RETURN mid;
END $$;
CREATE OR REPLACE FUNCTION public.founder_engine_forget(_memory_id bigint)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 PERFORM public.assert_founder();
 UPDATE public.engine_memory SET active=false WHERE id=_memory_id;
END $$;
CREATE OR REPLACE FUNCTION public.founder_engine_run(_what text DEFAULT 'check')
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
BEGIN
 PERFORM public.assert_founder();
 RETURN jsonb_build_object('ok',false,'runtime_ready',false,'message','AI background runtime has not yet been migrated to Neon Functions. No automated fixes are running.');
END $$;
REVOKE ALL ON FUNCTION public.founder_engine_overview() FROM PUBLIC,anon,anonymous;
REVOKE ALL ON FUNCTION public.founder_engine_settings(boolean,boolean,boolean) FROM PUBLIC,anon,anonymous;
REVOKE ALL ON FUNCTION public.founder_engine_decide(bigint,text) FROM PUBLIC,anon,anonymous;
REVOKE ALL ON FUNCTION public.founder_engine_issue(bigint,text) FROM PUBLIC,anon,anonymous;
REVOKE ALL ON FUNCTION public.founder_engine_instruct(text,text) FROM PUBLIC,anon,anonymous;
REVOKE ALL ON FUNCTION public.founder_engine_forget(bigint) FROM PUBLIC,anon,anonymous;
REVOKE ALL ON FUNCTION public.founder_engine_run(text) FROM PUBLIC,anon,anonymous;
GRANT EXECUTE ON FUNCTION public.founder_engine_overview() TO authenticated;
GRANT EXECUTE ON FUNCTION public.founder_engine_settings(boolean,boolean,boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.founder_engine_decide(bigint,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.founder_engine_issue(bigint,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.founder_engine_instruct(text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.founder_engine_forget(bigint) TO authenticated;
GRANT EXECUTE ON FUNCTION public.founder_engine_run(text) TO authenticated;

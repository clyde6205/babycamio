-- BabyCam's own sign-up confirmation emails, sent from babycam.io through Resend.
-- Used by the send-confirmation edge function (service role only).

CREATE TABLE IF NOT EXISTS public.confirmation_email_log (
  id bigserial PRIMARY KEY,
  email text NOT NULL,
  reason text NOT NULL DEFAULT 'signup',
  sent_at timestamptz NOT NULL DEFAULT now(),
  ok boolean,
  detail text
);
CREATE INDEX IF NOT EXISTS confirmation_email_log_email_idx ON public.confirmation_email_log (lower(email), sent_at DESC);
ALTER TABLE public.confirmation_email_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.confirmation_email_log FROM anon, authenticated;

-- Reserve a send for an unconfirmed account. Returns the user id, or NULL when there is
-- no such unconfirmed account or the email was sent too recently (1/min, 6/day, 300/hour overall).
CREATE OR REPLACE FUNCTION public.confirmation_reserve(_email text, _reason text DEFAULT 'signup')
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth
AS $$
DECLARE uid uuid;
BEGIN
  SELECT id INTO uid FROM auth.users
   WHERE lower(email) = lower(trim(_email)) AND email_confirmed_at IS NULL AND deleted_at IS NULL
   LIMIT 1;
  IF uid IS NULL THEN RETURN NULL; END IF;
  IF EXISTS (SELECT 1 FROM confirmation_email_log WHERE lower(email) = lower(trim(_email)) AND sent_at > now() - interval '60 seconds')
     OR (SELECT count(*) FROM confirmation_email_log WHERE lower(email) = lower(trim(_email)) AND sent_at > now() - interval '24 hours') >= 6
     OR (SELECT count(*) FROM confirmation_email_log WHERE sent_at > now() - interval '1 hour') >= 300 THEN
    RETURN NULL;
  END IF;
  INSERT INTO confirmation_email_log (email, reason) VALUES (lower(trim(_email)), left(coalesce(_reason, 'signup'), 40));
  RETURN uid;
END $$;

CREATE OR REPLACE FUNCTION public.confirmation_result(_email text, _ok boolean, _detail text)
RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = public
AS $$
  UPDATE confirmation_email_log SET ok = _ok, detail = left(_detail, 300)
   WHERE id = (SELECT id FROM confirmation_email_log WHERE lower(email) = lower(trim(_email)) ORDER BY sent_at DESC LIMIT 1);
$$;

-- Resend key for the edge function (kept in the encrypted Vault).
CREATE OR REPLACE FUNCTION public.email_send_key()
RETURNS text
LANGUAGE sql SECURITY DEFINER SET search_path = public, vault
AS $$ SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'resend_api_key' LIMIT 1 $$;

REVOKE ALL ON FUNCTION public.confirmation_reserve(text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.confirmation_result(text, boolean, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.email_send_key() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.confirmation_reserve(text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.confirmation_result(text, boolean, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.email_send_key() TO service_role;

-- Key that locks founder/engine-only functions (translate-locales).
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM vault.secrets WHERE name='engine_job_key') THEN
   PERFORM vault.create_secret(encode(gen_random_bytes(32),'hex'),'engine_job_key');
 END IF; END $$;
CREATE OR REPLACE FUNCTION public.engine_job_key() RETURNS text LANGUAGE sql SECURITY DEFINER SET search_path = public, vault
AS $$ SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name='engine_job_key' LIMIT 1 $$;
REVOKE ALL ON FUNCTION public.engine_job_key() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.engine_job_key() TO service_role;

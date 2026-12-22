-- ops_send_email had been left as a test stub (it only wrote to engine_test_mail), so founder
-- reports and alerts were never emailed. Restore the real Resend sender via pg_net.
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
      'from', coalesce((SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'ops_email_from' LIMIT 1), 'BabyCam.io <support@babycam.io>'),
      'to', jsonb_build_array(public.ops_support_email()),
      'subject', _subject,
      'text', _text)
  ) INTO req;
  RETURN req;
END;
$$;
REVOKE ALL ON FUNCTION public.ops_send_email(text, text) FROM PUBLIC, anon, authenticated;

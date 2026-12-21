-- Key for BabyCam's own AI worker (babycam-ai on Cloudflare). The value lives only in Vault
-- (stored once by the engineer, never in this file); edge functions read it with the service role.
CREATE OR REPLACE FUNCTION public.ai_api_key() RETURNS text LANGUAGE sql SECURITY DEFINER SET search_path = public, vault
AS $$ SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'ai_api_key' LIMIT 1 $$;
REVOKE ALL ON FUNCTION public.ai_api_key() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ai_api_key() TO service_role;

-- LiveKit keys can live in Supabase Vault (livekit_url, livekit_api_key, livekit_api_secret) as well as
-- in Edge Function secrets. Only the service role (server functions) may read them.
CREATE OR REPLACE FUNCTION public.livekit_config()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, vault
AS $$
  SELECT jsonb_build_object(
    'url', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'livekit_url' LIMIT 1),
    'key', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'livekit_api_key' LIMIT 1),
    'secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'livekit_api_secret' LIMIT 1));
$$;
REVOKE ALL ON FUNCTION public.livekit_config() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.livekit_config() TO service_role;

-- BabyCam independent Neon compatibility layer.
-- Neon Managed Better Auth owns neon_auth."user"; this app mirrors the signed-in
-- identity into public.auth_users through sync_current_user() because Neon does
-- not permit application triggers on its managed auth tables.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role NOLOGIN BYPASSRLS; END IF;
END
$$;
GRANT anon TO anonymous;

CREATE TABLE IF NOT EXISTS public.auth_users (
  id uuid PRIMARY KEY,
  email text UNIQUE,
  raw_user_meta_data jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  email_confirmed_at timestamptz,
  last_sign_in_at timestamptz,
  is_anonymous boolean NOT NULL DEFAULT false
);
ALTER TABLE public.auth_users ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.auth_users FROM anon, anonymous, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.sync_current_user()
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE uid uuid := auth.uid(); em text := auth.jwt() ->> 'email'; display_name text;
BEGIN
  IF uid IS NULL OR em IS NULL THEN RAISE EXCEPTION 'Authenticated user required'; END IF;
  display_name := COALESCE(auth.jwt() -> 'user_metadata' ->> 'display_name', auth.jwt() ->> 'name', split_part(em, '@', 1));
  INSERT INTO public.auth_users(id,email,raw_user_meta_data,created_at,updated_at,email_confirmed_at,last_sign_in_at,is_anonymous)
  VALUES (uid,em,jsonb_build_object('display_name',display_name),now(),now(),
          CASE WHEN COALESCE((auth.jwt() ->> 'email_verified')::boolean,false) THEN now() ELSE NULL END,now(),false)
  ON CONFLICT (id) DO UPDATE SET email=EXCLUDED.email, raw_user_meta_data=EXCLUDED.raw_user_meta_data,
    updated_at=now(),last_sign_in_at=now();
  RETURN uid;
END;
$$;
REVOKE ALL ON FUNCTION public.sync_current_user() FROM PUBLIC, anon, anonymous;
GRANT EXECUTE ON FUNCTION public.sync_current_user() TO authenticated;

CREATE SCHEMA IF NOT EXISTS storage;
CREATE TABLE IF NOT EXISTS storage.buckets (
  id text PRIMARY KEY, name text NOT NULL, public boolean NOT NULL DEFAULT false,
  file_size_limit bigint, allowed_mime_types text[]
);
CREATE TABLE IF NOT EXISTS storage.objects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(), bucket_id text NOT NULL REFERENCES storage.buckets(id) ON DELETE CASCADE,
  name text NOT NULL, metadata jsonb NOT NULL DEFAULT '{}'::jsonb, owner_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(bucket_id, name)
);
CREATE OR REPLACE FUNCTION storage.foldername(name text)
RETURNS text[] LANGUAGE sql IMMUTABLE AS $$ SELECT string_to_array(name, '/') $$;
INSERT INTO storage.buckets(id,name,public)
VALUES ('recordings','recordings',false),('sponsor-videos','sponsor-videos',false)
ON CONFLICT (id) DO NOTHING;

-- Fail closed for legacy Supabase pg_net/Vault calls. Payment secrets must be
-- supplied as Neon Function environment variables; these stubs never store plaintext.
CREATE SCHEMA IF NOT EXISTS net;
CREATE OR REPLACE FUNCTION net.http_post(url text, headers jsonb DEFAULT '{}'::jsonb, body jsonb DEFAULT '{}'::jsonb)
RETURNS bigint LANGUAGE sql AS $$ SELECT NULL::bigint $$;
CREATE OR REPLACE FUNCTION net.http_get(url text, headers jsonb DEFAULT '{}'::jsonb)
RETURNS bigint LANGUAGE sql AS $$ SELECT NULL::bigint $$;
CREATE SCHEMA IF NOT EXISTS vault;
CREATE TABLE IF NOT EXISTS vault.secrets (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text UNIQUE NOT NULL);
CREATE OR REPLACE VIEW vault.decrypted_secrets AS SELECT id, name, NULL::text AS decrypted_secret FROM vault.secrets;
CREATE OR REPLACE FUNCTION vault.create_secret(secret text, name text, description text DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Configure payment secrets as Neon Function environment variables.'; END $$;
CREATE OR REPLACE FUNCTION vault.update_secret(secret_id uuid, secret text)
RETURNS uuid LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Configure payment secrets as Neon Function environment variables.'; END $$;

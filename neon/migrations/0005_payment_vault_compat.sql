-- Payment secret accessors retained as fail-closed placeholders. Port actual provider credentials to Neon Function secrets.
-- Payments: provider keys live in Supabase Vault (encrypted), set from Admin → Payments.
-- Only the server (service_role) can read them; the founder sees which ones are set.

CREATE OR REPLACE FUNCTION public.payment_key_allowed(_name text)
RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  SELECT _name = ANY (ARRAY[
    'STRIPE_SECRET_KEY','STRIPE_WEBHOOK_SECRET',
    'PAYPAL_CLIENT_ID','PAYPAL_CLIENT_SECRET','PAYPAL_MODE',
    'PAYMONGO_SECRET_KEY','PAYMONGO_WEBHOOK_SECRET',
    'PAYMONGO_MONTHLY_PHP_CENTAVOS','PAYMONGO_ANNUAL_PHP_CENTAVOS'
  ]);
$$;
-- Server-side read (edge functions with the service role only).
CREATE OR REPLACE FUNCTION public.payment_key(_name text)
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, vault AS $$
  SELECT decrypted_secret FROM vault.decrypted_secrets
  WHERE name = 'pay_' || _name AND public.payment_key_allowed(_name) LIMIT 1;
$$;
-- Server-side write (payments-setup validates the key with the provider first).
CREATE OR REPLACE FUNCTION public.payment_set_key(_name text, _value text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, vault AS $$
DECLARE sid uuid;
BEGIN
  IF NOT public.payment_key_allowed(_name) THEN RAISE EXCEPTION 'unknown payment key %', _name; END IF;
  SELECT id INTO sid FROM vault.secrets WHERE name = 'pay_' || _name;
  IF coalesce(_value, '') = '' THEN
    IF sid IS NOT NULL THEN DELETE FROM vault.secrets WHERE id = sid; END IF;
  ELSIF sid IS NULL THEN
    PERFORM vault.create_secret(_value, 'pay_' || _name, 'BabyCam payments');
  ELSE
    PERFORM vault.update_secret(sid, _value);
  END IF;
END $$;
REVOKE ALL ON FUNCTION public.payment_key(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.payment_set_key(text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.payment_key(text) TO service_role;
GRANT EXECUTE ON FUNCTION public.payment_set_key(text, text) TO service_role;
-- Which payment methods are switched on (written by payments-setup; safe to show anyone).
CREATE OR REPLACE FUNCTION public.payment_methods_available()
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce((SELECT setting_value FROM public.app_settings WHERE setting_key = 'payment_methods'),
    '{"stripe":false,"paypal":false,"paymongo":false}'::jsonb);
$$;
GRANT EXECUTE ON FUNCTION public.payment_methods_available() TO anon, authenticated;
-- A payment can only ever be credited once, even if two confirmations race.
DO $$
BEGIN
  CREATE UNIQUE INDEX IF NOT EXISTS payments_provider_payment_uniq
    ON public.payments (payment_provider, provider_payment_id) WHERE provider_payment_id IS NOT NULL;
EXCEPTION WHEN unique_violation THEN
  RAISE NOTICE 'existing duplicate payments; unique index not created';
END $$;
-- Admin → Payments: every provider key can be listed (masked), revealed and edited by the founder.

CREATE OR REPLACE FUNCTION public.payment_key_allowed(_name text)
RETURNS boolean LANGUAGE sql IMMUTABLE AS $$
  SELECT _name = ANY (ARRAY[
    'STRIPE_SECRET_KEY','STRIPE_WEBHOOK_SECRET','STRIPE_PUBLISHABLE_KEY',
    'PAYPAL_CLIENT_ID','PAYPAL_CLIENT_SECRET','PAYPAL_MODE','PAYPAL_WEBHOOK_ID',
    'PAYMONGO_SECRET_KEY','PAYMONGO_WEBHOOK_SECRET','PAYMONGO_PUBLIC_KEY',
    'PAYMONGO_MONTHLY_PHP_CENTAVOS','PAYMONGO_ANNUAL_PHP_CENTAVOS',
    'XENDIT_SECRET_KEY','XENDIT_CALLBACK_TOKEN',
    'PADDLE_API_KEY','PADDLE_WEBHOOK_SECRET','PADDLE_CLIENT_TOKEN','PADDLE_PRICE_ID',
    'FLW_SECRET_KEY','FLW_PUBLIC_KEY','FLW_WEBHOOK_HASH',
    'RAZORPAY_KEY_ID','RAZORPAY_KEY_SECRET','RAZORPAY_WEBHOOK_SECRET',
    'PAYSTACK_SECRET_KEY','PAYSTACK_PUBLIC_KEY',
    'LEMONSQUEEZY_API_KEY','LEMONSQUEEZY_WEBHOOK_SECRET','LEMONSQUEEZY_STORE_ID',
    'SQUARE_ACCESS_TOKEN','SQUARE_LOCATION_ID','SQUARE_WEBHOOK_SIGNATURE_KEY',
    'MPESA_CONSUMER_KEY','MPESA_CONSUMER_SECRET','MPESA_SHORTCODE','MPESA_PASSKEY',
    'BITPAY_API_TOKEN','COINBASE_COMMERCE_API_KEY','COINBASE_COMMERCE_WEBHOOK_SECRET'
  ]);
$$;

-- Which allowed keys exist, with the last 4 characters and when they changed. Never the values.
CREATE OR REPLACE FUNCTION public.payment_key_list()
RETURNS TABLE(name text, last4 text, updated_at timestamptz) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, vault AS $$
  SELECT substr(s.name, 5), right(s.decrypted_secret, 4), s.updated_at
  FROM vault.decrypted_secrets s
  WHERE s.name LIKE 'pay\_%' AND public.payment_key_allowed(substr(s.name, 5));
$$;
REVOKE ALL ON FUNCTION public.payment_key_list() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.payment_key_list() TO service_role;

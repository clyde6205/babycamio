# BabyCam independent Neon backend

BabyCam's backend is being migrated away from Lovable and Supabase. Neon is the source of truth for Postgres, Managed Better Auth, the Data API, Object Storage, and Functions.

## Neon project

- Project: `babycam-independent`
- Region: Singapore (`ap-southeast-1`)
- Project ref: `dry-block-28589276`
- Default branch: `br-snowy-waterfall-bi4v0p1i`

## Database migrations

Apply in order:

1. `migrations/0001_compatibility.sql`
2. `migrations/0002_core_schema.sql`
3. `migrations/0003_rooms_and_security.sql`
4. `migrations/0004_founder_and_payments.sql`
5. `migrations/0005_payment_vault_compat.sql`
6. `migrations/0006_grants_and_storage_policies.sql`
7. `migrations/0007_founder_ai_console_safe.sql`
8. `migrations/0008_storage_and_viewer_tokens.sql`

The `public.auth_users` compatibility table is intentionally not exposed to the Data API. The browser calls `public.sync_current_user()` after a successful Neon Auth session; that function derives the identity from the verified JWT and creates the app profile/subscription through the original triggers.

## Vercel browser environment

- `VITE_NEON_URL`: Neon database base URL used by the Neon Supabase-compatible adapter.
- `VITE_NEON_STORAGE_FUNCTION_URL`: public URL for the authenticated storage function.
- `VITE_NEON_LIVEKIT_FUNCTION_URL`: public URL for the LiveKit token function.

No database password, service-role key, S3 secret, or payment secret belongs in a `VITE_*` variable.

## Neon Functions

Function source is under `functions/`. The functions use native Node 24 APIs and Neon-injected runtime credentials. `scripts/build-neon-functions.mjs` produces optional deployment bundles. Neon injects `DATABASE_URL`, `NEON_AUTH_BASE_URL`, `NEON_AUTH_JWKS_URL`, and Object Storage `AWS_*` credentials at runtime.

## Explicit migration boundaries

- Existing Supabase/Lovable user password hashes and account records were not available for export. Users must create a new Neon account using the same email and a new password. The founder email is automatically assigned the admin role on first sign-in.
- The original recordings/media files were not copied because the old storage backend is inaccessible. The new private Neon buckets are provisioned.
- LiveKit token code is ported to Neon Functions, but its `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, and `LIVEKIT_URL` must be supplied as Neon Function secrets before streaming works.
- AI chat and cry-classification endpoints are ported but gated off until `BABYCAM_AI_ENABLED=true` is explicitly authorized. No AI requests or credits are used while disabled.
- Payment database structures are migrated. Payment provider secrets are deliberately not copied into Postgres; payment endpoints must be ported to Neon Functions and configured with server-side PayMongo/PayPal secrets.
- Founder AI Engine tables and safe management RPCs are present, but the background AI worker and automated code-fix runtime remain disabled until migrated and audited. The UI cannot enable auto-fix yet.
- Legacy Supabase Edge Functions are retained only as migration reference. They are not part of the new Neon runtime.

Lovable is not required for development, deployment, or runtime.

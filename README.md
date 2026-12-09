# BabyCam.io

Private baby-camera monitoring built with React, TypeScript, Vite, Tailwind CSS, shadcn/ui, Neon Managed Auth/Postgres/Object Storage/Functions, LiveKit, and Capacitor.

## What the app does

- Camera owners create private rooms and broadcast from a phone or browser.
- Viewers watch through unguessable invitation/share links.
- Owners can invite viewers, share QR codes, use talkback, play lullabies, record clips, and monitor camera health.
- Neon stores accounts, profiles, rooms, invitations, subscriptions, payment records, settings, and storage metadata with row-level security.
- Neon Functions issue LiveKit tokens only after verifying the signed-in owner or a valid viewer/invitation token.

## Independent backend

BabyCam does not require Lovable or Supabase. The independent Neon backend project and migration notes are in `neon/README.md`.

Required Vercel browser environment variables:

```env
VITE_NEON_URL=https://YOUR-NEON-ENDPOINT/neondb
VITE_NEON_STORAGE_FUNCTION_URL=https://YOUR-BRANCH-ID-storageapi.compute.YOUR-REGION.aws.neon.tech
VITE_NEON_LIVEKIT_FUNCTION_URL=https://YOUR-BRANCH-ID-livekittoken.compute.YOUR-REGION.aws.neon.tech
VITE_NEON_AI_FUNCTION_URL=https://YOUR-BRANCH-ID-aichat.compute.YOUR-REGION.aws.neon.tech
```

These are public endpoints, not credentials. Never put a database password, S3 secret, provider secret, or service key in a `VITE_*` variable.

## Authentication and account transition

Neon Managed Auth handles password sign-in and email verification. After authentication, the client calls `public.sync_current_user()` to create the BabyCam profile and subscription records. The founder email receives the admin role through the existing database trigger.

The previous Supabase/Lovable user store was not available for export. Existing password hashes and user rows were not imported. Previous users must create a new Neon account using their existing email address and a new password. Original recordings were not copied because the old storage service was inaccessible.

## Neon Functions and secrets

Function source is under `neon/functions`:

- `storageapi`: private recordings and sponsor-video upload, signed download, and deletion.
- `livekittoken`: verifies user/viewer access and issues short-lived LiveKit tokens.
- `aichat`: gated AI chat and cry classification through Neon AI Gateway.

Neon injects the database, Auth, Data API, and Object Storage runtime credentials. Do not copy them into the browser.

LiveKit streaming requires these server-side Neon Function secrets:

```env
LIVEKIT_URL=wss://your-livekit-host
LIVEKIT_API_KEY=your-livekit-api-key
LIVEKIT_API_SECRET=your-livekit-api-secret
```

The old LiveKit secrets were not present in the connected Vercel environment and were not recoverable from the deleted backend. Streaming will return a configuration error until these are added.

AI calls are deliberately disabled by default. The AI Function requires `BABYCAM_AI_ENABLED=true` before it makes any paid Neon AI Gateway request. Do not enable it until the owner approves the provider usage/credit budget.

## Payments

Payment database structures and webhook-deduplication tables are preserved. Payment provider credentials must be configured as server-side Neon Function secrets before checkout/webhook functions are activated. Never store payment secrets in browser environment variables or database compatibility stubs.

## Build and deploy

```bash
npm install
npm run build
```

The build output is written to `dist/`. Vercel hosts the web app; Neon is the independent backend.

## Android app

Capacitor packages the local `dist` build. Build and sign Android from Android Studio. Do not commit keystores, `local.properties`, or generated Android build output.

## Security notes

- Every public-schema table has row-level security enabled.
- Private storage objects are owner/admin scoped; buckets are private.
- Viewer links use high-entropy grants and can be revoked.
- LiveKit tokens are short-lived and issued server-side.
- Payment webhooks must reject unsigned or unconfigured requests.
- Keep all server credentials in Neon Function secrets or Vercel server-only environment variables.

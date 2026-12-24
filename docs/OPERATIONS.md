# BabyCam.io operations guide

Where everything runs since the move off Lovable Cloud (21 Dec 2026), how to release, and which keys
each feature needs. Lovable is no longer used for anything: not hosting, not the database, not AI.

## Map

| Part | Where | Notes |
|---|---|---|
| Website / app (babycam.io) | Cloudflare Worker `babycam-site` | Serves the built site from GitHub branch `cf-dist`, pinned to one commit by the worker's `SITE_REF` binding. |
| Second copy of the site | Vercel project `babycamio-staging` (`prj_G43ET76wQG91nqevjRFDHaOboCLM`) | Has babycam.io attached too. Its env vars `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` and `VITE_SUPABASE_PROJECT_ID` point at the project below and override the code defaults. |
| Backend: sign-in, database, files, server functions, scheduled jobs | Owner's own Supabase project **babycamio**, ref `vuomcmimoufowgwgmsbb` | Free plan. Defaults for the URL and publishable key are in `vite.config.ts`. |
| Keep-alive | Cloudflare Worker `babycam-supabase-monitor` (`workers/supabase-keepalive.js`) | Every 6 hours (**to change to once a day** under the once-a-day rule: set the worker cron to `0 3 * * *`; the free plan pauses only after 7 days idle) makes a real sign-in-server check and a database read, so the free plan never pauses the project for inactivity. Check: https://babycam-supabase-monitor.clydeusa.workers.dev/health should show `"ok":true`. |
| AI (chat, cry detection, error troubleshooter, translations) | Cloudflare Worker `babycam-ai` (`workers/ai-worker.js`) running Cloudflare Workers AI (free daily allowance) | OpenAI-style `/v1/chat/completions`, plain and streaming. Supabase functions call it through `supabase/functions/_shared/ai.ts`. Health: https://babycam-ai.clydeusa.workers.dev/health |
| Missing-translation filler | Cloudflare Worker `babycam-i18n` (`workers/i18n-worker.js`) | Workers AI + D1. |
| Email | Resend, domain babycam.io (verified) | Sender `BabyCam.io <support@babycam.io>` (Vault `ops_email_from`); app emails from `hello@babycam.io`. |
| Live video | LiveKit Cloud | Keys are Supabase function secrets (see below). |

## Releasing a change

1. On `main`: `npm ci`, then `npx tsc --noEmit -p tsconfig.app.json`, `npx vitest run` and `npm run build` must all pass.
2. Commit and push `main`.
3. Copy the contents of `dist/` into a new commit on branch `cf-dist` (message `site build <sha7>`) and push it.
4. Set the `babycam-site` worker's `SITE_REF` binding to that `cf-dist` commit's full sha
   (Cloudflare API `PATCH /accounts/{account}/workers/scripts/babycam-site/settings`). babycam.io switches within a minute.
5. Also deploy the same `main` commit to the Vercel project (target production) and wait until it is READY.
6. Check https://babycam.io returns 200 and its HTML references the new `assets/index-*.js`.

Server functions are deployed to the Supabase project separately (Supabase dashboard, CLI or MCP `deploy_edge_function`);
functions that use `_shared/ai.ts` or `_shared/payments.ts` must be deployed with that file.

## Keys and secrets

Never commit or print a secret. Where each one lives:

| Feature | Secret | Where | Status on 21 Dec 2026 |
|---|---|---|---|
| Live video | `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `LIVEKIT_URL` | Supabase Vault (`livekit_api_key`, `livekit_api_secret`, `livekit_url`), read by `livekit-token` via `livekit_config()`; Edge Function secrets of the same names override | Set 22 Dec 2026 (Vault); LiveKit accepted the keys. |
| Email (alerts, confirmations, password reset) | `resend_api_key`, `ops_email_from` | Supabase Vault | Set (send-only key limited to babycam.io). |
| AI | `ai_api_key` (or function secret `AI_API_KEY`) and the `babycam-ai` worker secret `AI_KEY` — the same value | Supabase Vault + Cloudflare worker secret | Set. To rotate: change both to one new value. |
| Translation job lock | `engine_job_key` | Supabase Vault | Set (generated inside the database). |
| Payments (PayPal, PayMongo/GCash/Maya, Stripe, BitPay) | per provider | Function secrets, or the app's **Admin → Payments** page (stored in Vault) | Owner enters them in Admin → Payments when ready to take payments. |
| SMS alerts | Twilio SID / token / number | Each user's own settings (`provider_settings`) | Nothing to do. |

## Supabase settings the owner sets once in the dashboard

- **Authentication → URL Configuration**: Site URL `https://babycam.io`; Redirect URLs `https://babycam.io/**`.
  Confirmation and magic links return users to babycam.io only if this is set.
- **Authentication → Emails → SMTP** (recommended): Resend SMTP (`smtp.resend.com`, port 465, user `resend`,
  password = a Resend API key, sender `hello@babycam.io`). Supabase's built-in mailer has a very low hourly limit.

## Admin

Signing up with `clydeusa@zohomail.com` or `admin@babycam.io` gives the admin role automatically
(trigger `assign_founder_admin`). Admin opens Admin → AI Engine, Payments, and the Command Center.

## Scheduled jobs (pg_cron on the Supabase project)

| Job | Schedule (UTC) | What it does |
|---|---|---|
| `engine-tick` | 00:30 daily | AI Engine health checks and self-repair (was every 5 min; Admin can run it any time from Admin → AI Engine) |
| `engine-seo` | 02:17 daily | SEO ping |
| `engine-daily-report` | 00:00 daily (08:00 Manila) | Engine report email |
| `ops-alert-digest` | 00:10 daily | Emails any problem reports not yet sent. New problems also email immediately through the `ops_alert_on_insert` trigger (max one per 10 min) |
| `ops-daily-report` | 00:00 daily (08:00 Manila) | Admin numbers email |

The AI engineer (a Claude scheduled task, 03:41 and 15:41 Manila) reads `engine_issues`, `engine_proposals`,
`engine_memory` and `ops_alerts`, ships tested fixes, and writes to `engine_reports`.

## Leftovers from Lovable (safe to ignore)

- `src/integrations/supabase/previewAuthStorage.ts` only activates inside Lovable's editor preview; on babycam.io it uses normal storage.
- `supabase/functions/migration-export` / `migration-import` were the one-time copy tools; the copy was skipped (fresh start). `migration-import` is locked by a token.
- Vercel env vars `VITE_NEON_*` come from an earlier, unfinished Neon attempt and are not used by the app.

## Applying the daily-schedule migration

`supabase/migrations/20261224000000_daily_schedules_only.sql` is in git but is **not applied** to the live project by the repo owner agent (no live changes allowed). Apply it with the Supabase CLI/dashboard when ready.

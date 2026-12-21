# Project rules

- Map managed `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` into Vite's public config during builds, because hosted builds may omit the ignored local `.env` file.- Production runs on the owner's own Supabase project `vuomcmimoufowgwgmsbb`, the Cloudflare Workers `babycam-site`, `babycam-ai` and `babycam-supabase-monitor`, and a Vercel copy; Lovable is no longer used. Read `docs/OPERATIONS.md` before releasing or touching keys.

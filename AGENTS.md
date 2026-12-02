# Project rules

- Map managed `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` into Vite's public config during builds, because hosted builds may omit the ignored local `.env` file.
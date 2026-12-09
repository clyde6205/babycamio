import { createClient } from "@neon/neon-js/supabase";
import type { Database } from "./types";

const NEON_DATABASE_URL = import.meta.env.VITE_NEON_DATABASE_URL?.trim();

export const isSupabaseConfigured = Boolean(NEON_DATABASE_URL);

if (!isSupabaseConfigured) {
  console.error("[Neon] Missing VITE_NEON_DATABASE_URL. Configure the independent BabyCam Neon backend before building.");
}

// Keep the existing export name temporarily so the application can migrate
// incrementally without touching every consumer in one release. This is the
// Neon Supabase-compatible adapter: auth and PostgREST-style queries are served
// by Neon Managed Better Auth and Neon Data API, not Supabase.
export const supabase: any = createClient<Database>(
  NEON_DATABASE_URL || "https://missing-neon-configuration.invalid/neondb",
);

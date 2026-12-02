// ONE-TIME MIGRATION — receiving end on the owner's own Supabase project.
// Stores JSON payloads in the private migration.inbox table (applied later with SQL)
// and writes storage files straight into the matching bucket.
// Delete this function once the migration is verified.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import postgres from "https://deno.land/x/postgresjs@v3.4.4/mod.js";

const TOKEN_SHA256 = "3731eee8911e8db690c9cda1747acdb606eab2c57d039b59afd2dfa4c9dfa0e2";

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });

async function sha256(text: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

serve(async (req) => {
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  if ((await sha256(req.headers.get("x-migration-token") ?? "")) !== TOKEN_SHA256) return json({ error: "forbidden" }, 403);

  const bucket = req.headers.get("x-bucket");
  if (bucket) {
    if (!["recordings", "sponsor-videos"].includes(bucket)) return json({ error: "bucket not allowed" }, 400);
    const path = decodeURIComponent(req.headers.get("x-path") ?? "");
    if (!path || path.includes("..")) return json({ error: "bad path" }, 400);
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { error } = await admin.storage.from(bucket).upload(path, await req.blob(), {
      upsert: true,
      contentType: req.headers.get("Content-Type") ?? "application/octet-stream",
    });
    if (error) return json({ error: error.message }, 500);
    return json({ stored: `${bucket}/${path}` });
  }

  const { kind, key, payload } = await req.json();
  if (!kind || !key) return json({ error: "kind and key required" }, 400);
  const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { max: 1, prepare: false });
  try {
    await sql`insert into migration.inbox (kind, key, payload) values (${kind}, ${key}, ${sql.json(payload)})`;
    return json({ stored: `${kind}/${key}` });
  } finally {
    await sql.end();
  }
});

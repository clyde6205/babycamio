// ONE-TIME MIGRATION — runs on the Lovable Cloud backend and copies everything
// (accounts, app data, storage files and streaming keys) server-to-server into the
// owner's own Supabase project. Guarded by a secret token (only its SHA-256 is in code).
// Delete this function once the migration is verified.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import postgres from "https://deno.land/x/postgresjs@v3.4.4/mod.js";

const TOKEN_SHA256 = "3731eee8911e8db690c9cda1747acdb606eab2c57d039b59afd2dfa4c9dfa0e2";
const IMPORT_URL = "https://vuomcmimoufowgwgmsbb.supabase.co/functions/v1/migration-import";
const SECRET_NAMES = [
  "LIVEKIT_API_KEY", "LIVEKIT_API_SECRET", "LIVEKIT_URL", "LOVABLE_API_KEY",
  "STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET", "BITPAY_API_TOKEN", "RESEND_API_KEY",
  "TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "TWILIO_PHONE_NUMBER", "VAPID_PUBLIC_KEY",
  "VAPID_PRIVATE_KEY", "HEALTH_CHECK_SECRET", "APP_BASE_URL", "ALLOWED_CHECKOUT_ORIGINS",
];

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });

async function sha256(text: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function push(token: string, body: BodyInit, headers: Record<string, string>) {
  const response = await fetch(IMPORT_URL, { method: "POST", headers: { "x-migration-token": token, ...headers }, body });
  if (!response.ok) throw new Error(`import ${response.status}: ${(await response.text()).slice(0, 300)}`);
  return response.json();
}

const pushJson = (token: string, kind: string, key: string, payload: unknown) =>
  push(token, JSON.stringify({ kind, key, payload }), { "Content-Type": "application/json" });

serve(async (req) => {
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  const token = req.headers.get("x-migration-token") ?? "";
  if ((await sha256(token)) !== TOKEN_SHA256) return json({ error: "forbidden" }, 403);

  const body = await req.json().catch(() => ({}));
  const action = String(body.action ?? "manifest");
  const sql = postgres(Deno.env.get("SUPABASE_DB_URL")!, { max: 1, prepare: false });

  try {
    const tables: string[] = (await sql`
      select table_name from information_schema.tables
      where table_schema = 'public' and table_type = 'BASE TABLE' order by table_name`).map((r) => r.table_name);

    if (action === "manifest") {
      const counts: Record<string, number> = {};
      for (const t of tables) counts[t] = Number((await sql.unsafe(`select count(*)::int as n from public."${t}"`))[0].n);
      const storage = await sql`select bucket_id, count(*)::int n, coalesce(sum((metadata->>'size')::bigint),0)::bigint bytes from storage.objects group by 1`;
      const users = (await sql`select count(*)::int n from auth.users`)[0].n;
      const secrets = Object.fromEntries(SECRET_NAMES.map((n) => [n, Boolean(Deno.env.get(n))]));
      return json({ tables: counts, storage, users, secrets });
    }

    if (action === "secrets") {
      const values: Record<string, string> = {};
      for (const name of SECRET_NAMES) { const v = Deno.env.get(name); if (v) values[name] = v; }
      await pushJson(token, "secrets", "env", values);
      return json({ pushed: Object.keys(values) });
    }

    if (action === "auth") {
      const users = await sql`select * from auth.users`;
      const identities = await sql`select * from auth.identities`;
      await pushJson(token, "auth", "users", users);
      await pushJson(token, "auth", "identities", identities);
      return json({ users: users.length, identities: identities.length });
    }

    if (action === "tables") {
      const result: Record<string, number> = {};
      for (const t of tables) {
        const rows = await sql.unsafe(`select * from public."${t}"`);
        for (let i = 0; i < rows.length; i += 500) {
          await pushJson(token, "table", t, rows.slice(i, i + 500));
        }
        result[t] = rows.length;
      }
      const buckets = await sql`select * from storage.buckets`;
      await pushJson(token, "table", "storage.buckets", buckets);
      return json({ tables: result, buckets: buckets.length });
    }

    if (action === "storage") {
      const offset = Number(body.offset ?? 0);
      const limit = Math.min(Number(body.limit ?? 10), 50);
      const objects = await sql`
        select bucket_id, name, metadata from storage.objects
        where bucket_id in ('recordings', 'sponsor-videos')
        order by bucket_id, name offset ${offset} limit ${limit}`;
      const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
      const copied: string[] = [];
      const failed: Array<{ name: string; error: string }> = [];
      for (const object of objects) {
        try {
          const { data, error } = await admin.storage.from(object.bucket_id).download(object.name);
          if (error || !data) throw error ?? new Error("empty download");
          await push(token, data, {
            "Content-Type": String(object.metadata?.mimetype || "application/octet-stream").split(";")[0].trim(),
            "x-bucket": object.bucket_id,
            "x-path": encodeURIComponent(object.name),
          });
          copied.push(object.name);
        } catch (error) {
          failed.push({ name: object.name, error: String((error as Error)?.message ?? error) });
        }
      }
      return json({ copied: copied.length, failed, next_offset: offset + objects.length, done: objects.length < limit });
    }

    return json({ error: "unknown action" }, 400);
  } catch (error) {
    return json({ error: String((error as Error)?.message ?? error) }, 500);
  } finally {
    await sql.end();
  }
});

import { neon } from "@neondatabase/serverless";
import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { createRemoteJWKSet, jwtVerify } from "jose";

const sql = neon(process.env.DATABASE_URL);
const jwks = createRemoteJWKSet(new URL(process.env.NEON_AUTH_JWKS_URL));
const issuer = new URL(process.env.NEON_AUTH_BASE_URL).origin;
const s3 = new S3Client({
  region: process.env.AWS_REGION,
  endpoint: process.env.AWS_ENDPOINT_URL_S3,
  forcePathStyle: true,
  credentials: { accessKeyId: process.env.AWS_ACCESS_KEY_ID, secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY },
});
const ALLOWED_ORIGINS = new Set([
  "https://babycam.io",
  "https://www.babycam.io",
  "https://babycamio-staging-git-neon-1c6a1b-clydeusazohomailcoms-projects.vercel.app",
]);

function cors(request) {
  const origin = request.headers.get("origin") || "";
  if (!ALLOWED_ORIGINS.has(origin)) return null;
  return {
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers": "authorization, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}
function json(request, data, status = 200) {
  const headers = cors(request);
  if (!headers) return new Response("Forbidden origin", { status: 403 });
  return Response.json(data, { status, headers: { ...headers, "Cache-Control": "no-store" } });
}
async function requireUser(request) {
  const header = request.headers.get("authorization") || "";
  if (!header.toLowerCase().startsWith("bearer ")) throw new Error("Authentication required");
  const { payload } = await jwtVerify(header.slice(7), jwks, { issuer });
  if (typeof payload.sub !== "string") throw new Error("Invalid session");
  return { id: payload.sub, email: typeof payload.email === "string" ? payload.email : "" };
}
async function isAdmin(userId) {
  const rows = await sql`SELECT EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = ${userId}::uuid AND role = 'admin'::public.app_role
  ) AS allowed`;
  return Boolean(rows[0]?.allowed);
}
async function canAccess(bucket, key, user, action) {
  if (!["recordings", "sponsor-videos"].includes(bucket)) return false;
  const admin = await isAdmin(user.id);
  if (bucket === "sponsor-videos") {
    if (action === "upload" || action === "delete") return admin;
    if (admin) return true;
    const rows = await sql`SELECT EXISTS (
      SELECT 1 FROM public.sponsor_videos
      WHERE storage_path = ${key} AND is_active = true
    ) AS allowed`;
    return Boolean(rows[0]?.allowed);
  }
  return admin || key.startsWith(`${user.id}/`);
}
function safeKey(key) {
  return typeof key === "string" && key.length > 0 && key.length <= 1024 &&
    !key.startsWith("/") && !key.split("/").some((part) => part === "..");
}
const handler = {
  async fetch(request) {
    const headers = cors(request);
    if (!headers) return new Response("Forbidden origin", { status: 403 });
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
    if (request.method !== "POST") return json(request, { error: "Method not allowed" }, 405);
    try {
      const user = await requireUser(request);
      const body = await request.json();
      const action = new URL(request.url).pathname.replace(/\/+$/, "").split("/").pop();
      if (action === "upload-url") {
        const { bucket, key, contentType = "application/octet-stream", upsert = false } = body;
        if (!safeKey(key) || !(await canAccess(bucket, key, user, "upload"))) return json(request, { error: "Not authorized to upload this object" }, 403);
        if (!upsert) {
          const existing = await sql`SELECT 1 FROM storage.objects WHERE bucket_id = ${bucket} AND name = ${key} LIMIT 1`;
          if (existing.length) return json(request, { error: "Object already exists" }, 409);
        }
        const signedUrl = await getSignedUrl(s3, new PutObjectCommand({ Bucket: bucket, Key: key, ContentType: contentType }), { expiresIn: 300 });
        return json(request, { signedUrl, headers: { "Content-Type": contentType }, path: key });
      }
      if (action === "confirm-upload") {
        const { bucket, key, contentType = "application/octet-stream", size = 0 } = body;
        if (!safeKey(key) || !(await canAccess(bucket, key, user, "upload"))) return json(request, { error: "Not authorized to confirm this upload" }, 403);
        await sql`INSERT INTO storage.objects (bucket_id, name, owner_id, metadata)
          VALUES (${bucket}, ${key}, ${user.id}::uuid, jsonb_build_object('size', ${Number(size)}, 'mimetype', ${contentType}))
          ON CONFLICT (bucket_id, name) DO UPDATE SET owner_id = EXCLUDED.owner_id, metadata = EXCLUDED.metadata, updated_at = now()`;
        return json(request, { path: key });
      }
      if (action === "download-url") {
        const { bucket, key, expiresIn = 3600 } = body;
        if (!safeKey(key) || !(await canAccess(bucket, key, user, "download"))) return json(request, { error: "Not authorized to read this object" }, 403);
        const seconds = Math.max(30, Math.min(Number(expiresIn) || 3600, 604800));
        const signedUrl = await getSignedUrl(s3, new GetObjectCommand({ Bucket: bucket, Key: key }), { expiresIn: seconds });
        return json(request, { signedUrl, path: key });
      }
      if (action === "delete") {
        const { bucket, keys } = body;
        if (!Array.isArray(keys) || keys.length < 1 || keys.length > 50) return json(request, { error: "Invalid object list" }, 400);
        for (const key of keys) {
          if (!safeKey(key) || !(await canAccess(bucket, key, user, "delete"))) return json(request, { error: "Not authorized to delete this object" }, 403);
        }
        for (const key of keys) {
          await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
          await sql`DELETE FROM storage.objects WHERE bucket_id = ${bucket} AND name = ${key}`;
        }
        return json(request, { data: keys.map((name) => ({ name })) });
      }
      return json(request, { error: "Unknown storage action" }, 404);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Storage request failed";
      const status = /Authentication required|Invalid session|Unauthorized/i.test(message) ? 401 : 400;
      return json(request, { error: message }, status);
    }
  },
};
export default handler;

import { createClient, SupabaseAuthAdapter } from "@neon/neon-js/supabase";
import type { Database } from "./types";

const AUTH_URL = import.meta.env.VITE_NEON_AUTH_URL?.trim();
const DATA_API_URL = import.meta.env.VITE_NEON_DATA_API_URL?.trim();
const STORAGE_FUNCTION_URL = import.meta.env.VITE_NEON_STORAGE_FUNCTION_URL?.trim();

export const isNeonConfigured = Boolean(AUTH_URL && DATA_API_URL);

if (!isNeonConfigured) {
  console.error("[Neon] Missing VITE_NEON_AUTH_URL or VITE_NEON_DATA_API_URL. Configure the independent BabyCam backend before building.");
}

// Neon SDK requires the auth adapter and Data API URL as separate configuration.
// Passing a single URL here silently leaves the auth/data clients unconfigured.
const neonClient: any = createClient<Database>({
  auth: {
    url: AUTH_URL || "https://missing-neon-auth-configuration.invalid",
    adapter: SupabaseAuthAdapter(),
  },
  dataApi: {
    url: DATA_API_URL || "https://missing-neon-data-api-configuration.invalid/neondb/rest/v1",
  },
});

async function storageRequest(action: string, payload: Record<string, unknown>) {
  try {
    if (!STORAGE_FUNCTION_URL) throw new Error("Neon storage service is not configured");
    const { data: { session } } = await neonClient.auth.getSession();
    const token = session?.token || session?.access_token;
    if (!token) throw new Error("Please sign in before accessing cloud storage");
    const response = await fetch(`${STORAGE_FUNCTION_URL}/${action}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || `Storage request failed (${response.status})`);
    return { data: result, error: null };
  } catch (error: any) {
    return { data: null, error: { message: error?.message || "Storage request failed" } };
  }
}

const functions = {
  async invoke(name: string, options: any = {}) {
    const aiUrl = import.meta.env.VITE_NEON_AI_FUNCTION_URL?.trim();
    const livekitUrl = import.meta.env.VITE_NEON_LIVEKIT_FUNCTION_URL?.trim();
    const endpoints: Record<string, string | undefined> = {
      "ai-chat": aiUrl,
      "ai-cry-detection": aiUrl ? `${aiUrl}/cry-detection` : undefined,
      "livekit-token": livekitUrl,
    };
    const endpoint = endpoints[name];
    if (!endpoint) return { data: null, error: { message: `The ${name} server action has not yet been migrated to Neon.` } };
    try {
      const { data: { session } } = await neonClient.auth.getSession();
      const token = session?.token || session?.access_token;
      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (token) headers.Authorization = `Bearer ${token}`;
      const response = await fetch(endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify(options.body || {}),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) return { data: null, error: { message: result.error || `Request failed (${response.status})` } };
      return { data: result, error: null };
    } catch (error: any) {
      return { data: null, error: { message: error?.message || "Neon Function request failed" } };
    }
  },
};

const storage = {
  from(bucket: string) {
    return {
      async upload(path: string, file: Blob, options: any = {}) {
        const contentType = options.contentType || (file as File).type || "application/octet-stream";
        const signed = await storageRequest("upload-url", {
          bucket, key: path, contentType, upsert: Boolean(options.upsert),
        });
        if (signed.error) return signed;
        try {
          const uploaded = await fetch((signed.data as any).signedUrl, {
            method: "PUT",
            headers: (signed.data as any).headers || { "Content-Type": contentType },
            body: file,
          });
          if (!uploaded.ok) throw new Error(`Object upload failed (${uploaded.status})`);
          const confirmed = await storageRequest("confirm-upload", {
            bucket, key: path, contentType, size: file.size,
          });
          if (confirmed.error) return confirmed;
          return { data: { path, fullPath: `${bucket}/${path}` }, error: null };
        } catch (error: any) {
          return { data: null, error: { message: error?.message || "Object upload failed" } };
        }
      },
      async createSignedUrl(path: string, expiresIn = 3600) {
        const result = await storageRequest("download-url", { bucket, key: path, expiresIn });
        if (result.error) return result;
        return { data: { signedUrl: (result.data as any).signedUrl, path }, error: null };
      },
      async remove(paths: string[]) {
        const result = await storageRequest("delete", { bucket, keys: paths });
        if (result.error) return result;
        return { data: (result.data as any).data || [], error: null };
      },
    };
  },
};

export const supabase: any = Object.assign(neonClient, { storage, functions });

import { createClient } from "@neon/neon-js/supabase";
import type { Database } from "./types";

const NEON_URL = import.meta.env.VITE_NEON_URL?.trim();
const STORAGE_FUNCTION_URL = import.meta.env.VITE_NEON_STORAGE_FUNCTION_URL?.trim();

export const isSupabaseConfigured = Boolean(NEON_URL);

if (!isSupabaseConfigured) {
  console.error("[Neon] Missing VITE_NEON_URL. Configure the independent BabyCam Neon backend before building.");
}

const neonClient: any = createClient<Database>(
  NEON_URL || "https://missing-neon-configuration.invalid/neondb",
);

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

export const supabase: any = Object.assign(neonClient, { storage });

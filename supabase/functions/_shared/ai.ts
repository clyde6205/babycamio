// BabyCam.io's own AI endpoint (Cloudflare Worker "babycam-ai", OpenAI chat-completions format,
// answered by Cloudflare Workers AI). Replaces the Lovable AI gateway after the move off Lovable Cloud.
// Key: the function secret AI_API_KEY if set, otherwise the Vault secret "ai_api_key" read through
// the service-role-only function public.ai_api_key(). AI_BASE_URL can point somewhere else.
export const AI_BASE_URL = (Deno.env.get("AI_BASE_URL") || "https://babycam-ai.clydeusa.workers.dev/v1").replace(/\/+$/, "");

let cached: string | null = null;

export async function aiKey(): Promise<string | null> {
  if (cached) return cached;
  const fromEnv = Deno.env.get("AI_API_KEY");
  if (fromEnv) return (cached = fromEnv);
  const url = Deno.env.get("SUPABASE_URL");
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !service) return null;
  try {
    const res = await fetch(`${url}/rest/v1/rpc/ai_api_key`, {
      method: "POST",
      headers: { apikey: service, Authorization: `Bearer ${service}`, "Content-Type": "application/json" },
      body: "{}",
    });
    if (!res.ok) return null;
    const key = await res.json();
    return typeof key === "string" && key ? (cached = key) : null;
  } catch {
    return null;
  }
}

type Message = { role: "system" | "user" | "assistant"; content: string };

/** POSTs a chat-completions request and returns the raw Response (for streaming or error handling). */
export function chatCompletions(
  key: string,
  body: { messages: Message[]; stream?: boolean; max_tokens?: number; temperature?: number; response_format?: { type: "json_object" } },
): Promise<Response> {
  return fetch(`${AI_BASE_URL}/chat/completions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: "babycam-default", ...body }),
  });
}

/** Non-streaming helper: returns the answer text, or throws an Error carrying the HTTP status. */
export async function chatText(key: string, body: Parameters<typeof chatCompletions>[1]): Promise<string> {
  const res = await chatCompletions(key, { ...body, stream: false });
  if (!res.ok) {
    const err = new Error(`ai ${res.status} ${(await res.text()).slice(0, 200)}`) as Error & { statusCode?: number };
    err.statusCode = res.status;
    throw err;
  }
  const out = await res.json();
  return String(out?.choices?.[0]?.message?.content ?? "");
}

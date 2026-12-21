// BabyCam.io AI (Cloudflare Worker "babycam-ai"): replaces the Lovable AI gateway after the move off
// Lovable Cloud. Speaks the OpenAI chat-completions format (POST /v1/chat/completions, with or without
// stream: true) and answers with Cloudflare Workers AI (free daily allowance), so the Supabase functions
// ai-chat, ai-cry-detection, troubleshoot-error and translate-locales only changed their address and key.
// Callers must send "Authorization: Bearer <AI_KEY>" (a Worker secret, also stored as the Supabase
// function secret AI_API_KEY). The requested model name is ignored: one strong free model answers all.
const MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type",
};
const json = (data, status = 200) => Response.json(data, { status, headers: cors });

function cleanMessages(messages) {
  return (Array.isArray(messages) ? messages : [])
    .filter((m) => m && typeof m.role === "string")
    .map((m) => ({
      role: ["system", "user", "assistant"].includes(m.role) ? m.role : "user",
      content: typeof m.content === "string" ? m.content
        : Array.isArray(m.content) ? m.content.map((p) => (typeof p?.text === "string" ? p.text : "")).join("\n") : String(m.content ?? ""),
    }));
}

function quotaError(e) {
  const msg = String(e?.message || e);
  return /4006|daily free allocation|neurons|rate limit|429/i.test(msg);
}

/** Turns Workers AI's stream ("data: {"response":"..."}") into OpenAI chat-completion chunks. */
function toOpenAiStream(stream) {
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  let buffer = "";
  const chunk = (delta, finish = null) =>
    enc.encode(`data: ${JSON.stringify({ id: "babycam-ai", object: "chat.completion.chunk", model: MODEL, choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`);
  return stream.pipeThrough(new TransformStream({
    start(controller) { controller.enqueue(chunk({ role: "assistant", content: "" })); },
    transform(part, controller) {
      buffer += dec.decode(part, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        const data = line.startsWith("data:") ? line.slice(5).trim() : "";
        if (!data || data === "[DONE]") continue;
        try {
          const text = JSON.parse(data).response;
          if (typeof text === "string" && text) controller.enqueue(chunk({ content: text }));
        } catch { /* partial or non-JSON line */ }
      }
    },
    flush(controller) {
      controller.enqueue(chunk({}, "stop"));
      controller.enqueue(enc.encode("data: [DONE]\n\n"));
    },
  }));
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (req.method === "OPTIONS") return new Response(null, { headers: cors });
    if (url.pathname === "/health") return json({ service: "BabyCam AI", model: MODEL, ready: Boolean(env.AI && env.AI_KEY) });
    if (url.pathname !== "/v1/chat/completions" || req.method !== "POST") return json({ error: "Not found" }, 404);
    if (!env.AI_KEY || req.headers.get("Authorization") !== `Bearer ${env.AI_KEY}`) return json({ error: { message: "Unauthorized" } }, 401);

    let body;
    try { body = await req.json(); } catch { return json({ error: { message: "Invalid JSON" } }, 400); }
    const messages = cleanMessages(body.messages);
    if (!messages.length) return json({ error: { message: "messages required" } }, 400);
    if (body.response_format?.type === "json_object") {
      messages.unshift({ role: "system", content: "Reply with one valid JSON object only. No markdown, no code fences, no extra text." });
    }
    const options = {
      messages,
      max_tokens: Math.min(Number(body.max_tokens) || 2048, 4096),
      temperature: typeof body.temperature === "number" ? body.temperature : 0.4,
    };

    try {
      if (body.stream === true) {
        const stream = await env.AI.run(MODEL, { ...options, stream: true });
        return new Response(toOpenAiStream(stream), { headers: { ...cors, "Content-Type": "text/event-stream", "Cache-Control": "no-cache" } });
      }
      const out = await env.AI.run(MODEL, options);
      const content = typeof out?.response === "string" ? out.response : JSON.stringify(out?.response ?? "");
      return json({
        id: "babycam-ai", object: "chat.completion", model: MODEL,
        choices: [{ index: 0, message: { role: "assistant", content }, finish_reason: "stop" }],
        usage: out?.usage ?? null,
      });
    } catch (e) {
      if (quotaError(e)) return json({ error: { message: "Daily free AI allowance used up; try again tomorrow." } }, 429);
      console.error("BABYCAM_AI_ERROR", String(e?.message || e).slice(0, 300));
      return json({ error: { message: "AI service error" } }, 502);
    }
  },
};

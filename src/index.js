const answer = "你的问题触发了安全限制，所以我不能回答。";
const delays = new Map([["refuse-mini", 0], ["refuse-pro", 600], ["refuse-r1", 2000]]);
const maxBytes = 64 * 1024;
const usage = { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 };
const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type",
  "Access-Control-Expose-Headers": "Retry-After",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
};
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
const json = data => Response.json(data, { headers });

function error(status, message, code, extra = {}) {
  const type = status === 429 ? "rate_limit_error" : "invalid_request_error";
  return Response.json({ error: { message, type, param: null, code } },
    { status, headers: { ...headers, ...extra } });
}

// Content-Length may be absent on streamed uploads.
async function readBody(request) {
  if (Number(request.headers.get("Content-Length")) > maxBytes) return;
  const bytes = new Uint8Array(maxBytes);
  let size = 0;
  for await (const chunk of request.body) {
    if (size + chunk.length > maxBytes) return;
    bytes.set(chunk, size);
    size += chunk.length;
  }
  return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, size)));
}

async function* events(meta, includeUsage) {
  const base = { ...meta, object: "chat.completion.chunk" };
  if (includeUsage) base.usage = null;
  const frame = (delta, finish_reason = null) => ({
    ...base, choices: [{ index: 0, delta, finish_reason }],
  });
  yield frame({ role: "assistant", content: "" });
  await wait(delays.get(meta.model));
  for (const content of answer) {
    yield frame({ content });
    await wait(45);
  }
  yield frame({}, "stop");
  if (includeUsage) yield { ...base, choices: [], usage };
}

function stream(meta, includeUsage) {
  const encoder = new TextEncoder();
  const iterator = events(meta, includeUsage);
  const body = new ReadableStream({
    async pull(controller) {
      const { value, done } = await iterator.next();
      const data = done ? "[DONE]" : JSON.stringify(value);
      controller.enqueue(encoder.encode("data: " + data + "\n\n"));
      if (done) controller.close();
    },
    cancel() { return iterator.return(); },
  });
  return new Response(body, {
    headers: { ...headers, "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store, no-transform" },
  });
}

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname.replace(/\/$/, "");
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
    if (path === "/health" && request.method === "GET") return json({ status: "ok" });

    const models = path === "/v1/models";
    if (!models && path !== "/v1/chat/completions") return error(404, "Unknown endpoint", "not_found");
    const method = models ? "GET" : "POST";
    if (request.method !== method) return error(405, "Use " + method, "method_not_allowed", { Allow: method });

    const key = request.headers.get("CF-Connecting-IP") || "local";
    const { success } = await env.LIMITER.limit({ key });
    if (!success) return error(429, "Please retry in 60 seconds", "rate_limit_exceeded", { "Retry-After": "60" });
    if (models) return json({
      object: "list",
      data: Array.from(delays.keys(), id => ({ id, object: "model", created: 1797984000, owned_by: "refuse-ai" })),
    });

    let input;
    try { input = await readBody(request); }
    catch { return error(400, "Expected a JSON body", "invalid_json"); }
    if (input === undefined) return error(413, "Maximum body size is 64 KiB", "body_too_large");
    if (!Array.isArray(input?.messages) || !input.messages.length ||
        input.messages.some(m => typeof m?.role !== "string") ||
        (input.stream !== undefined && typeof input.stream !== "boolean")) {
      return error(400, "Expected non-empty messages with roles and optional boolean stream", "invalid_request");
    }
    const model = input.model ?? "refuse-mini";
    if (!delays.has(model)) return error(404, "See GET /v1/models", "model_not_found");
    const meta = { id: "chatcmpl-" + crypto.randomUUID(), created: Math.floor(Date.now() / 1000), model };
    if (input.stream) return stream(meta, input.stream_options?.include_usage === true);
    await wait(delays.get(model));
    return json({
      ...meta, object: "chat.completion",
      choices: [{ index: 0, message: { role: "assistant", content: answer }, finish_reason: "stop" }],
      usage,
    });
  },
};

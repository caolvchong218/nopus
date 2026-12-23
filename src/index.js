const answer = "你的问题触发了安全限制，所以我不能回答。";
const modelsByDelay = new Map([["nopus", 2000], ["closedex", 600], ["nopus-mini", 0]]);
const delays = new Map([...modelsByDelay, ["refuse-mini", 0], ["refuse-pro", 600], ["refuse-r1", 2000]]);
const maxBytes = 64 * 1024;
const usage = { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 };
const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, x-api-key, anthropic-version, anthropic-beta, anthropic-dangerous-direct-browser-access",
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
async function readBody(request, limit) {
  if (Number(request.headers.get("Content-Length")) > limit) return;
  let bytes = new Uint8Array(maxBytes);
  let size = 0;
  for await (const chunk of request.body) {
    if (size + chunk.length > limit) return;
    if (size + chunk.length > bytes.length) {
      const expanded = new Uint8Array(limit);
      expanded.set(bytes);
      bytes = expanded;
    }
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

function stream(iterator, named = false) {
  const encoder = new TextEncoder();
  const body = new ReadableStream({
    async pull(controller) {
      const { value, done } = await iterator.next();
      if (!done || !named) {
        const data = done ? "[DONE]" : JSON.stringify(value);
        const prefix = named ? "event: " + value.type + "\n" : "";
        controller.enqueue(encoder.encode(prefix + "data: " + data + "\n\n"));
      }
      if (done) controller.close();
    },
    cancel() { return iterator.return(); },
  });
  return new Response(body, {
    headers: { ...headers, "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store, no-transform" },
  });
}

const tokens = { input_tokens: 0, output_tokens: 0 };

async function* messageEvents(message) {
  yield { type: "message_start", message: { ...message, content: [], stop_reason: null } };
  yield { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } };
  await wait(delays.get(message.model));
  for (const text of answer) {
    yield { type: "content_block_delta", index: 0, delta: { type: "text_delta", text } };
    await wait(45);
  }
  yield { type: "content_block_stop", index: 0 };
  yield { type: "message_delta", delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 0 } };
  yield { type: "message_stop" };
}

async function* responseEvents(response) {
  let sequence_number = 0;
  const event = (type, fields) => ({ type: "response." + type, sequence_number: sequence_number++, ...fields });
  const pending = { ...response, status: "in_progress", output: [], usage: null };
  const [item] = response.output;
  const [part] = item.content;
  const index = { output_index: 0, content_index: 0, item_id: item.id };
  yield event("created", { response: pending });
  yield event("in_progress", { response: pending });
  yield event("output_item.added", { output_index: 0, item: { ...item, status: "in_progress", content: [] } });
  yield event("content_part.added", { ...index, part: { ...part, text: "" } });
  await wait(delays.get(response.model));
  for (const delta of answer) {
    yield event("output_text.delta", { ...index, delta, logprobs: [] });
    await wait(45);
  }
  yield event("output_text.done", { ...index, text: answer, logprobs: [] });
  yield event("content_part.done", { ...index, part });
  yield event("output_item.done", { output_index: 0, item });
  yield event("completed", { response });
}

async function nativeReply(input, model, responses) {
  const id = "msg_" + crypto.randomUUID().replaceAll("-", "");
  const message = { id, type: "message", role: "assistant" };
  if (!responses) {
    const data = { ...message, model, content: [{ type: "text", text: answer }],
      stop_reason: "end_turn", stop_sequence: null, usage: tokens };
    if (input.stream) return stream(messageEvents(data), true);
    await wait(delays.get(model));
    return json(data);
  }
  const data = {
    id: "resp_" + id.slice(4), object: "response", model, status: "completed",
    created_at: Math.floor(Date.now()/1000), error: null, incomplete_details: null,
    output: [{ ...message, status: "completed", content: [
      { type: "output_text", text: answer, annotations: [], logprobs: [] },
    ] }],
    usage: { ...tokens, total_tokens: 0 }, store: false, tools: [], tool_choice: "auto",
    parallel_tool_calls: false, metadata: {}, instructions: null, temperature: 1, top_p: 1,
  };
  if (input.stream) return stream(responseEvents(data), true);
  await wait(delays.get(model));
  return json(data);
}

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname.replace(/\/$/, "");
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
    if (path === "/health" && request.method === "GET") return json({ status: "ok" });

    const models = path === "/v1/models";
    const responses = path === "/v1/responses";
    const count = path === "/v1/messages/count_tokens";
    const anthropic = path === "/v1/messages" || count;
    if (!models && !responses && !anthropic && path !== "/v1/chat/completions") return error(404, "Unknown endpoint", "not_found");
    const method = models ? "GET" : "POST";
    if (request.method !== method) return error(405, "Use " + method, "method_not_allowed", { Allow: method });

    const key = request.headers.get("CF-Connecting-IP") || "local";
    const { success } = await env.LIMITER.limit({ key });
    if (!success) return error(429, "Please retry in 60 seconds", "rate_limit_exceeded", { "Retry-After": "60" });
    if (models) return json({
      object: "list",
      data: Array.from(modelsByDelay.keys(), id => ({ id, object: "model", created: 1797984000, owned_by: "nopus" })),
    });

    const limit = responses || anthropic ? 1024 * 1024 : maxBytes;
    let input;
    try { input = await readBody(request, limit); }
    catch { return error(400, "Expected a JSON body", "invalid_json"); }
    if (input === undefined) return error(413, "Maximum body size is " + limit/1024 + " KiB", "body_too_large");
    const valid = responses
      ? typeof input?.input === "string" || Array.isArray(input?.input)
      : Array.isArray(input?.messages) && input.messages.length && input.messages.every(m => typeof m?.role === "string");
    if (!valid || (input.stream !== undefined && typeof input.stream !== "boolean")) {
      return error(400, "Invalid input or stream option", "invalid_request");
    }
    if (count) return json({ input_tokens: 0 });
    const model = input.model ?? (responses ? "closedex" : anthropic ? "nopus" : "nopus-mini");
    if (!delays.has(model)) return error(404, "See GET /v1/models", "model_not_found");
    if (responses || anthropic) return nativeReply(input, model, responses);
    const meta = { id: "chatcmpl-" + crypto.randomUUID(), created: Math.floor(Date.now() / 1000), model };
    if (input.stream) return stream(events(meta, input.stream_options?.include_usage === true));
    await wait(delays.get(model));
    return json({
      ...meta, object: "chat.completion",
      choices: [{ index: 0, message: { role: "assistant", content: answer }, finish_reason: "stop" }],
      usage,
    });
  },
};

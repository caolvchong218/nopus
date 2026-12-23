import test from "node:test";
import assert from "node:assert/strict";
import worker from "../src/index.js";

const url = "https://example.org/v1/";
const messages = [{ role: "user", content: "1+1?" }];
const answer = "你的问题触发了安全限制，所以我不能回答。";
const env = { LIMITER: { limit: async () => ({success:true}) } };
function post(data, bindings = env) {
  return worker.fetch(new Request(url + "chat/completions", {
    method: "POST", body: typeof data === "string" ? data : JSON.stringify(data),
  }), bindings);
}

test("model catalog and cross-origin preflight", async () => {
  const result = await worker.fetch(new Request(url + "models"), env);
  assert.deepEqual((await result.json()).data.map(m => m.id), ["refuse-mini","refuse-pro","refuse-r1"]);
  const options = await worker.fetch(new Request(url+"chat/completions",{method:"OPTIONS"}), env);
  assert.equal(options.status, 204);
  assert.equal(options.headers.get("Access-Control-Allow-Origin"), "*");
});
test("fixed response and zero usage", async () => {
  const result = await (await post({messages})).json();
  assert.equal(result.choices[0].message.content, answer);
  assert.equal(result.usage.total_tokens, 0);
});
test("SSE with optional usage and terminator", async () => {
  const res = await post({messages, stream:true, stream_options:{include_usage:true}});
  const frames = (await res.text()).trim().split("\n\n");
  assert.equal(frames.pop(), "data: [DONE]");
  const chunks = frames.map(frame => JSON.parse(frame.slice(6)));
  assert.equal(chunks.pop().usage.total_tokens, 0);
  assert.equal(chunks.at(-1).choices[0].finish_reason, "stop");
  assert.equal(chunks.map(c => c.choices[0].delta.content).join(""), answer);
  assert.equal(new Set(chunks.map(c => c.id)).size, 1);
});
test("invalid requests and byte cap", async () => {
  for (const [data, status] of [["{",400],[{},400],[{messages:[]},400],
    [{messages,stream:1},400],[{messages,model:"bad"},404],["字".repeat(22000),413]]) {
    assert.equal((await post(data)).status,status);
  }
});
test("rate limit before parsing", async () => {
  const res = await post("bad",{LIMITER:{limit:async()=>({success:false})}});
  assert.equal(res.status,429);
  assert.equal(res.headers.get("Retry-After"),"60");
});

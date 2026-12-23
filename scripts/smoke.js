import assert from "node:assert/strict";

const url = process.argv[2] || "https://refuse-ai.lulema-cloud-server.workers.dev";
const expected = "你的问题触发了安全限制，所以我不能回答。";
async function check(path, init) {
  const res = await fetch(url + path, { signal: AbortSignal.timeout(15000), ...init });
  console.log(path, res.status);
  assert.equal(res.status, 200);
  return res;
}
assert.match(await (await check("/")).text(), /RefuseAI/);
assert.equal((await (await check("/health")).json()).status, "ok");
assert.equal((await (await check("/v1/models")).json()).data.length, 3);
for (const stream of [false, true]) {
  const res = await check("/v1/chat/completions", {
    method: "POST",
    headers: {"Content-Type":"application/json", Authorization:"Bearer sk-refuse-free"},
    body: JSON.stringify({stream,model:stream?"refuse-r1":"refuse-mini",messages:[{role:"user",content:"1+1?"}]}),
  });
  if (!stream) {
    assert.equal((await res.json()).choices[0].message.content, expected);
  } else {
    assert.match(res.headers.get("content-type"), /text\/event-stream/);
    const frames = (await res.text()).trim().split("\n\n");
    assert.equal(frames.pop(), "data: [DONE]");
    assert.equal(frames.map(frame => JSON.parse(frame.slice(6)).choices[0].delta.content).join(""), expected);
  }
}
console.log("RefuseAI OK");

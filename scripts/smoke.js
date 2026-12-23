import assert from "node:assert/strict";

const url = process.argv[2] || "https://nopus.lulema-cloud-server.workers.dev";
const expected = "你的问题触发了安全限制，所以我不能回答。";
async function check(path, init) {
  const res = await fetch(url + path, { signal: AbortSignal.timeout(15000), ...init });
  console.log(path, res.status);
  assert.equal(res.status, 200);
  return res;
}
assert.match(await (await check("/")).text(), /Nopus/);
assert.equal((await (await check("/health")).json()).status, "ok");
assert.equal((await (await check("/v1/models")).json()).data.length, 3);
for (const stream of [false, true]) {
  const res = await check("/v1/chat/completions", {
    method: "POST",
    headers: {"Content-Type":"application/json", Authorization:"Bearer sk-" + crypto.randomUUID().replaceAll("-","")},
    body: JSON.stringify({stream,model:stream?"nopus":"nopus-mini",messages:[{role:"user",content:"1+1?"}]}),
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
for (const [path,body] of [["messages",{model:"nopus-mini",messages:[{role:"user",content:"hi"}]}],
  ["responses",{model:"closedex",input:"hi"}]]) {
  const data = await (await check("/v1/" + path, {
    method:"POST", headers:{"Content-Type":"application/json"},body:JSON.stringify(body),
  })).json();
  assert.equal((data.output?.[0] ?? data).content[0].text,expected);
}
console.log("Nopus OK");

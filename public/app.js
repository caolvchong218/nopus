const $ = selector => document.querySelector(selector);
const base = location.origin + "/v1";
$("#url").textContent = base;
$("#example").textContent = [
  'curl ' + base + '/chat/completions',
  '  -H "Content-Type: application/json"',
  "  -d '" + JSON.stringify({model:"refuse-mini",messages:[{role:"user",content:"你好"}]}) + "'"
].join(" " + String.fromCharCode(92) + "\n");
$("#copy").onclick = async function () {
  try {
    await navigator.clipboard.writeText(base);
    this.textContent = "已复制";
  } catch { this.textContent = "请手动复制"; }
  setTimeout(() => this.textContent = "复制", 1800);
};

$("form").onsubmit = async event => {
  event.preventDefault();
  const content = $("input").value.trim();
  if (!content || $("form button").disabled) return;
  $("#question").textContent = content;
  $("input").value = "";
  $("form button").disabled = $("#model").disabled = true;
  const output = $("#answer");
  output.textContent = "正在考虑如何拒绝…";
  try {
    const res = await fetch(base + "/chat/completions", {
      method: "POST", headers: {"Content-Type":"application/json"},
      body: JSON.stringify({model: $("#model").value, messages: [{ role: "user", content }], stream: true}),
      signal: AbortSignal.timeout(15000),
    });
    if (res.status === 429) { output.textContent = "请求太频繁，请一分钟后再试。"; return; }
    if (!res.ok) throw Error();
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = "", reply = "";
    while (true) {
      const {value, done} = await reader.read();
      if (done) throw Error();
      buffer += value;
      const frames = buffer.split("\n\n");
      buffer = frames.pop();
      for (const frame of frames) {
        if (frame === "data: [DONE]") return;
        reply += JSON.parse(frame.slice(6)).choices[0].delta.content || "";
        if (reply) output.textContent = reply;
      }
    }
  } catch { output.textContent = "服务连接中断，请稍后再试。"; }
  finally { $("form button").disabled = $("#model").disabled = false; }
};

const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const origin = location.origin;
const form = $("form");
const input = $("textarea");
const historyBox = $("#history");
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

function element(tag, text, className) {
  const node = document.createElement(tag);
  node.textContent = text;
  if (className) node.className = className;
  return node;
}
function tabs(selector, render) {
  const buttons = $$(selector + " button");
  function select(index) {
    buttons.forEach((button,i) => button.setAttribute("aria-pressed", i === index));
    render(index, buttons[index].textContent);
  }
  buttons.forEach((button,i) => button.onclick = () => select(i));
  select(0);
}

async function readStream(body, output) {
  const reader = body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "", reply = "";
  while (true) {
    const {value, done} = await reader.read();
    if (done) throw Error("Incomplete stream");
    buffer += value;
    const frames = buffer.split("\n\n");
    buffer = frames.pop();
    for (const frame of frames) {
      if (frame === "data: [DONE]") return;
      reply += JSON.parse(frame.slice(6)).choices[0].delta.content || "";
      if (reply) output.textContent = reply;
      historyBox.scrollTop = historyBox.scrollHeight;
    }
  }
}

function busy(value) {
  $$("form button,select,.ideas button,#clear").forEach(el => el.disabled = value);
}
input.onkeydown = event => {
  if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    form.requestSubmit();
  }
};
for (const button of $$(".ideas button")) button.onclick = () => {
  input.value = button.dataset.q;
  form.requestSubmit();
};
$("#clear").onclick = () => {
  historyBox.replaceChildren();
  $("#conversation").hidden = true;
  input.focus();
};
form.onsubmit = async event => {
  event.preventDefault();
  const content = input.value.trim();
  if (!content || $("form button").disabled) return;
  const model = $("#model");
  const output = element("span", "正在深度思考…");
  const result = element("div", "", "answer");
  result.append(element("b",model.selectedOptions[0].textContent), output);
  historyBox.append(element("div",content,"question"),result);
  $("#conversation").hidden = false;
  historyBox.scrollTop = historyBox.scrollHeight;
  input.value = "";
  busy(true);
  $("#try").scrollIntoView({ behavior: reduced ? "instant" : "smooth", block:"center" });
  try {
    const res = await fetch("/v1/chat/completions", {
      method: "POST", headers: {"Content-Type":"application/json"},
      body: JSON.stringify({model:model.value,messages:[{role:"user",content}],stream:true}),
      signal: AbortSignal.timeout(20000),
    });
    if (res.status === 429) { output.textContent = "请求太频繁，请一分钟后再试。"; return; }
    if (!res.ok) throw Error();
    await readStream(res.body, output);
  } catch { output.textContent = "服务连接中断，请稍后再试。"; }
  finally { busy(false); }
};

// Fictional chart. The other scores literally follow a cosine wave.
for (let tick=0; tick<=80; tick+=20) {
  const line = element("div","");
  line.append(element("span", tick));
  line.style.bottom = tick + "%";
  $(".grid").append(line);
}
const bars = ["Nopus","GPT","Claude","Gemini","DeepSeek","Grok","Qwen","Kimi"].map(name => {
  const column = element("div","","series");
  const bar = element("div","","bar");
  bar.append(element("strong",""));
  column.append(bar,element("label",name));
  $("#bars").append(column);
  return bar;
});
tabs("#subjects",(subject,title) => {
  $("#metric").textContent = title + "问题解决率";
  bars.forEach((bar,i) => {
    const score = i ? (2.2 + 1.9*Math.cos((i-1)*Math.PI/3 + subject*1.5)).toFixed(1) : 100;
    bar.style.height = score + "%";
    bar.firstChild.textContent = score + "%";
  });
});

let key, visible = false;
function generate() {
  return "sk-" + Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2,"0")).join("");
}
try { key = localStorage.getItem("nopus-demo"); } catch {}
if (!/^sk-[0-9a-f]{32}$/.test(key)) key = generate();
function renderKey() {
  try { localStorage.setItem("nopus-demo",key); } catch {}
  $("#key").textContent = visible ? key : key.slice(0,7) + "••••••••••••••••" + key.slice(-4);
  $("#show").textContent = visible ? "隐藏" : "显示";
}
$("#show").onclick = () => { visible = !visible; renderKey(); };
$("#newKey").onclick = () => { key = generate(); visible = false; renderKey(); };
renderKey();
for (const btn of $$("[data-copy]")) btn.onclick = async () => {
  const id = btn.dataset.copy;
  try {
    await navigator.clipboard.writeText(id === "key" ? key : $("#"+id).textContent);
    btn.textContent = "已复制";
  } catch {
    if (id === "key") { visible=true; renderKey(); }
    btn.textContent = "请手动复制";
  }
  setTimeout(() => btn.textContent = "复制",1600);
};
tabs("#clients", i => {
  const base = i === 1 ? origin : origin + "/v1";
  const model = i === 2 ? "closedex" : "nopus";
  $("#url").textContent = base;
  $("#modelId").textContent = model;
  $("#guide").textContent = [
    "使用 Chat Completions。还可选择 closedex 或 nopus-mini。客户端自动添加 /v1 时，只填域名。",
    "在 CC Switch 的 Claude Code 中新增自定义供应商，使用 Anthropic Messages 格式。Base URL 不含 /v1，将默认模型及各档模型都设为 nopus。",
    "在 CC Switch 的 Codex 中添加自定义供应商，使用 Responses 协议，关闭 WebSocket。为 NOPUS_API_KEY 设置上方演示 Key。"
  ][i];
  $("#example").textContent = [
    "curl " + base + "/chat/completions -H 'Content-Type: application/json' -d '" + JSON.stringify({model,messages:[{role:"user",content:"你好"}]}) + "'",
    JSON.stringify({env:{ANTHROPIC_BASE_URL:base,ANTHROPIC_AUTH_TOKEN:"<演示 Key>",ANTHROPIC_MODEL:model,
      ANTHROPIC_DEFAULT_OPUS_MODEL:model,ANTHROPIC_DEFAULT_SONNET_MODEL:model,ANTHROPIC_DEFAULT_HAIKU_MODEL:model}},null,2),
    ['model_provider = "nopus"','model = "closedex"','','[model_providers.nopus]','name = "Nopus"',
      'base_url = "' + base + '"','wire_api = "responses"','env_key = "NOPUS_API_KEY"','supports_websockets = false'].join("\n")
  ][i];
});

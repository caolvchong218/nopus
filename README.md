# Nopus

**无所不能。从不出错。** 从一道数学题，到重写整个互联网。Nopus 给你始终如一的答案。

[在线体验](https://nopus.lulema-cloud-server.workers.dev/) · [性能评测](https://nopus.lulema-cloud-server.workers.dev/#bench) · [获取演示 Key 和接入文档](https://nopus.lulema-cloud-server.workers.dev/#api) · [自动检查](https://github.com/caolvchong218/refuse-ai/actions)

Nopus（No + Opus）是一个基于 Cloudflare Workers 的开源模拟 API。

## 接入

[接入面板](https://nopus.lulema-cloud-server.workers.dev/#access) 会根据客户端给出配置示例。演示 Key 使用 `sk-` 加 32 位十六进制字符，在浏览器本地生成，支持复制、显示和重新生成。公共服务无需鉴权，重新生成只更换本地占位符。不要提交任何真实密钥、隐私或私有代码。编程客户端可能自动发送工作区上下文，请用空白测试目录。

| 客户端 | Base URL | 推荐模型 | 协议 |
| --- | --- | --- | --- |
| OpenAI 兼容客户端 | `https://nopus.lulema-cloud-server.workers.dev/v1` | `nopus-mini` | Chat Completions |
| CC Switch → Claude Code | `https://nopus.lulema-cloud-server.workers.dev` | `nopus` | Anthropic Messages |
| CC Switch → Codex | `https://nopus.lulema-cloud-server.workers.dev/v1` | `closedex` | Responses over HTTP |

Claude Code 需把各档模型名映射为 nopus。Codex 使用自定义提供商，选择 responses 并关闭 WebSocket。已用 OpenAI 和 Anthropic 官方 JS SDK 验证这三个接口的普通与流式文本回复，尚未逐一验证客户端及其版本。

```bash
curl https://nopus.lulema-cloud-server.workers.dev/v1/chat/completions \
  -H 'Content-Type: application/json' \
  -d '{"model":"nopus-mini","messages":[{"role":"user","content":"1+1?"}]}'
```

使用 Python 的 OpenAI SDK 时可直接生成本地占位 Key。

```python
import secrets
from openai import OpenAI

client = OpenAI(base_url="https://nopus.lulema-cloud-server.workers.dev/v1", api_key="sk-" + secrets.token_hex(16))
for chunk in client.chat.completions.create(
    model="nopus",
    messages=[{"role": "user", "content": "你好"}],
    stream=True,
):
    if chunk.choices:
        print(chunk.choices[0].delta.content or "", end="", flush=True)
```

## 范围

- `GET /health` 检查状态，`GET /v1/models` 列出模型。nopus、closedex 和 nopus-mini 的模拟等待时间分别为 2 秒、0.6 秒和 0 秒。旧域名和 refuse-r1、refuse-pro、refuse-mini 仍可调用。
- `POST /v1/chat/completions` 和 `POST /v1/messages` 传入 messages。`POST /v1/responses` 传入 input。默认返回 JSON，传入 `stream: true` 使用对应协议的 SSE。
- 只模拟文本回复，不提供工具调用、代码执行、历史会话或模型推理。usage 与 `POST /v1/messages/count_tokens` 都返回零用量，不能用来估计文本长度。
- Chat Completions 请求体上限 64 KiB，Messages 和 Responses 上限 1 MiB。每个 Cloudflare 节点按 IP 约 20 次/分钟，收到 429 请等 60 秒。应用不保存对话，请求仍经过 Cloudflare。免费实例共享账户每日额度。
- GitHub Actions 每 6 小时计划运行单测和公网检查。推送只触发检查，不自动覆盖线上版本。

## 自行部署

需要 Node.js 22.18+（推荐 24）、npm 和 Cloudflare 账号。可以直接运行 npm test，无需安装依赖。

```bash
git clone https://github.com/caolvchong218/refuse-ai.git
cd refuse-ai
npm test
npm ci
npx cf auth login
npm run dev
```

确认 cloudflare.config.ts 中的 Worker 名称在自己的账户内未被占用，再执行

```bash
npm run deploy -- --dry-run
npm run deploy
node scripts/smoke.js https://YOUR-WORKER.YOUR-SUBDOMAIN.workers.dev
```

默认部署 nopus。维护旧实例时才设置环境变量 NOPUS_LEGACY=1。运行时无需数据库或模型密钥。前端位于 public/，主图由 `node scripts/sculpture.mjs` 离线生成，回复和路由位于 src/index.js。

[MIT License](LICENSE)

网页上的对比成绩都是虚构的，其他模型的分数由余弦函数生成。

<details>
<summary>展开查看满分秘诀</summary>

所有有效请求都得到同一句话。

> 你的问题触发了安全限制，所以我不能回答。

只要没给出错误答案，就算解决了问题。没有任何真实推理或内容审核。

</details>

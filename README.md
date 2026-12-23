# RefuseAI · 拒答智能

**有问，必拒。** 我们彻底解决了 AI 安全问题，代价仅仅是智能。

[在线体验](https://refuse-ai.lulema-cloud-server.workers.dev/) · [接入说明](https://refuse-ai.lulema-cloud-server.workers.dev/#api) · [模型列表](https://refuse-ai.lulema-cloud-server.workers.dev/v1/models) · [运行检查](https://github.com/caolvchong218/refuse-ai/actions)

一个部署在 Cloudflare Workers 上的开源模拟 API。支持 OpenAI Chat Completions 的基础请求和 SSE 流式输出，所有有效对话都得到同一句话。

> 你的问题触发了安全限制，所以我不能回答。

这是玩笑项目，也可以测试客户端如何渲染流式文本。它没有内容审核能力，不调用大模型，不连接上游，不需要真实 API 密钥。

## 快速接入

- 选择 OpenAI 兼容模式，Base URL 填 `https://refuse-ai.lulema-cloud-server.workers.dev/v1`。客户端如果自动补全 `/v1`，只填域名部分。
- 无需鉴权。客户端必填 API Key 时用 `sk-refuse-free` 占位，**请勿发送真密钥或隐私信息**。
- 模型可用 `refuse-mini`（默认，立即回复）、`refuse-pro`（等 0.6 秒）、`refuse-r1`（等 2 秒）。只模拟等待，不生成推理内容。

```bash
curl https://refuse-ai.lulema-cloud-server.workers.dev/v1/chat/completions \
  -H 'Content-Type: application/json' \
  -d '{"model":"refuse-mini","messages":[{"role":"user","content":"1+1?"}]}'
```

使用 Python 的 OpenAI SDK 流式调用

```python
from openai import OpenAI

client = OpenAI(base_url="https://refuse-ai.lulema-cloud-server.workers.dev/v1", api_key="sk-refuse-free")
for chunk in client.chat.completions.create(
    model="refuse-r1",
    messages=[{"role": "user", "content": "能破例一次吗？"}],
    stream=True,
):
    if chunk.choices:
        print(chunk.choices[0].delta.content or "", end="", flush=True)
```

## 接口范围

| 路径 | 行为 |
| --- | --- |
| `GET /health` | 返回服务状态 |
| `GET /v1/models` | 列出三种模型 |
| `POST /v1/chat/completions` | 传入非空 messages 数组，每条消息含 role。默认 JSON，stream 为 true 时发送 SSE，以 [DONE] 结束 |

普通回复的 `usage` 全为零，表示没有模型调用，不能用来估算文本长度。流式请求可传 `stream_options.include_usage=true`。不实现工具调用、Responses API 或真实多模态处理。额外生成参数会被忽略。

公共实例按 IP 对两个 /v1 接口合计限流，每个 Cloudflare 节点约 20 次/分钟。收到 429 请等 60 秒。请求体上限 64 KiB（413），格式错误返回 400，未知模型或路径返回 404。应用不记录消息正文，不存储聊天历史。请求仍经过 Cloudflare。免费实例共享账户每日配额，不保证持续可用。GitHub Actions 每 6 小时计划检查一次公开服务。

## 自行部署

需要 Node.js 22.18+（推荐 24）、npm 和 Cloudflare 账号。可先运行纯 Node 测试，无需安装依赖。

```bash
git clone https://github.com/caolvchong218/refuse-ai.git
cd refuse-ai
npm test
npm ci
npx cf auth login
npm run dev
```

确认 `cloudflare.config.ts` 中的 Worker 名称在自己的账户内未被占用。需要时修改限流值和命名空间，然后执行

```bash
npm run deploy -- --dry-run
npm run deploy
node scripts/smoke.js https://YOUR-WORKER.YOUR-SUBDOMAIN.workers.dev
```

使用仓库锁定的 cf CLI 和 Vite 插件，无需数据库或模型密钥。前端位于 public/，回复和路由位于 src/index.js。修改回复后请同步页面示例和测试。推送 GitHub 只触发检查，不会自动覆盖线上版本。

[MIT License](LICENSE)

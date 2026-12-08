# Connect an agent

horrorxUAKS speaks the OpenAI API. Anything that lets you set a **base URL** and an **API key** can use it.

| Setting | Value |
|---|---|
| Base URL | `http://127.0.0.1:8787/v1` (or your public address plus `/v1`) |
| API key | A client key from the **Clients** page (`hx-...`) |
| Model | A route name such as `auto`, or `provider/model` |

The **Connect an agent** page of the web UI shows copy-and-paste snippets with your real address filled in.

## SDKs

**Python**

```python
from openai import OpenAI

client = OpenAI(base_url="http://127.0.0.1:8787/v1", api_key="hx-YOUR_CLIENT_KEY")
reply = client.chat.completions.create(
    model="auto",
    messages=[{"role": "user", "content": "Hello"}],
)
print(reply.choices[0].message.content)
```

**Node.js**

```js
import OpenAI from "openai";

const client = new OpenAI({ baseURL: "http://127.0.0.1:8787/v1", apiKey: "hx-YOUR_CLIENT_KEY" });
const reply = await client.chat.completions.create({
  model: "auto",
  messages: [{ role: "user", content: "Hello" }],
});
console.log(reply.choices[0].message.content);
```

**Streaming** works the same way: pass `stream=True` / `stream: true`.

**LangChain**

```python
from langchain_openai import ChatOpenAI

llm = ChatOpenAI(base_url="http://127.0.0.1:8787/v1", api_key="hx-YOUR_CLIENT_KEY", model="auto")
```

## Environment variables

Many tools read these:

```bash
export OPENAI_BASE_URL=http://127.0.0.1:8787/v1
export OPENAI_API_KEY=hx-YOUR_CLIENT_KEY
```

Older tools read `OPENAI_API_BASE` instead of `OPENAI_BASE_URL`.

## Tools

| Tool | Where to put it |
|---|---|
| Cline | API Provider **OpenAI Compatible**: Base URL, API Key, Model ID. |
| Open WebUI | Admin Panel, Settings, Connections, OpenAI: add a connection with the URL (ending in `/v1`) and the key. |
| aider | `OPENAI_API_BASE` and `OPENAI_API_KEY`, and a model written as `openai/auto`. |
| n8n and similar | OpenAI credentials with a custom base URL. |
| **Buddy** | `providers.proxy.baseUrl` = `.../v1`, `protocol` = `openai`, `model` = your route, and the client key as `PROXY_KEY`. |

For any other tool, look for "OpenAI compatible", "custom base URL" or "OpenAI API base".

## Local or public address?

Use `http://127.0.0.1:8787` when the agent runs on the same machine as UAKS. Use the public address from your [Cloudflare tunnel](cloudflare-tunnel.md) when the agent runs elsewhere.

Some editors send requests from the vendor's servers rather than from your computer. For those, `127.0.0.1` cannot work: use the public address.

## What is supported

| Endpoint | Notes |
|---|---|
| `POST /v1/chat/completions` | Streaming, tool calls and vision pass through unchanged. |
| `POST /v1/completions` | Legacy text completions. |
| `POST /v1/embeddings` | Routed like chat. |
| `POST /v1/images/generations` | If the provider supports it. |
| `POST /v1/moderations` | If the provider supports it. |
| `GET /v1/models` | Lists your routes and every provider model UAKS knows. |

UAKS only swaps the model name and the key. Everything else in the request is forwarded as sent, so provider-specific fields keep working. If a provider rejects a field agents send, list it under **Edit provider, Remove these request fields**.

**Not supported yet:** tools that speak only Anthropic's native `/v1/messages` protocol (for example Claude Code), and file-upload endpoints (audio transcription).

## Check it from a terminal

```bash
curl http://127.0.0.1:8787/v1/models -H "Authorization: Bearer hx-YOUR_CLIENT_KEY"
```

See the full [HTTP API reference](http-api.md).

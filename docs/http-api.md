# HTTP API

horrorxUAKS exposes the OpenAI API under `/v1`. Anything that talks to OpenAI can talk to it by changing the base URL and key.

## Authentication

Send a client key in either header:

```text
Authorization: Bearer hx-YOUR_CLIENT_KEY
x-api-key: hx-YOUR_CLIENT_KEY
```

## Endpoints

| Method and path | Needs a client key | Purpose |
|---|---|---|
| `POST /v1/chat/completions` | yes | Chat. Streaming, tools and vision pass through. |
| `POST /v1/completions` | yes | Legacy completions. |
| `POST /v1/embeddings` | yes | Embeddings. |
| `POST /v1/images/generations` | yes | Image generation, if the provider supports it. |
| `POST /v1/moderations` | yes | Moderation, if the provider supports it. |
| `GET /v1/models` | yes | Your routes and every provider model UAKS knows. |
| `OPTIONS /v1/*` | no | CORS preflight. |
| `GET /health` | no | `{"ok": true, "version": "0.1.0"}` |
| `GET /.well-known/uaks` | no | Discovery document. |

Request bodies are JSON, up to 25 MB.

## The model field

| Value | Meaning |
|---|---|
| a route name, such as `auto` | The route's targets. |
| `provider/model` | A specific provider and model. |
| `a,b,c` | A comma list of the above. An instant fallback chain. |
| anything else | `404 model_not_found`, or the fallback route if one is set. |

UAKS replaces `model` with the real upstream name and sends the provider's key. Every other field is forwarded as sent, except fields you configured to drop for that provider.

## Streaming

Set `"stream": true`. UAKS returns `text/event-stream`, and `stream_options` (for example `{"include_usage": true}`) reaches the provider untouched. Three things make it dependable:

1. **Events pass through unchanged.** UAKS reads the **first chunk** before it commits, so an error hidden in a 200 response still triggers fallback. After the first byte reaches you, the stream belongs to one provider. If it is interrupted you get a final `data:` event with an error, then `data: [DONE]`. If the client disconnects, the request to the provider is cancelled.
2. **Providers that cannot stream still work.** If you ask for a stream and the provider answers with one finished completion, UAKS turns it into events: a role chunk, the text in small pieces (and `reasoning_content`, if present), tool calls with their full arguments, a finish chunk, a usage chunk if you asked for it with `stream_options.include_usage`, and `[DONE]`. The response carries `x-uaks-stream: simulated`. It works for `chat/completions` and legacy `completions`.
3. **Keep-alive while waiting.** If nothing has arrived after the keep-alive interval (15 seconds by default, see **Settings**), UAKS commits the response and sends a comment line (`: uaks keep-alive`) every few seconds until the provider answers. This stops tunnels and proxies, which cut idle connections after about 100 seconds, from killing a request while UAKS tries the next key. Comments are ignored by every SSE client.

Because the status code is already `200` once keep-alive has started, a failure after that point is delivered as an event instead of an HTTP error:

```text
data: {"error":{"message":"All upstream attempts failed. ...","type":"api_error","code":"all_upstreams_failed", ...}}

data: [DONE]
```

Fast failures (before the interval) still return a normal HTTP error status. The `x-uaks-*` headers cannot be sent after keep-alive has started; a comment line such as `: uaks provider=groq model=llama-3.3-70b-versatile attempts=2` carries the same information. Set the interval to `0` to turn keep-alive off.

## Response headers

| Header | Value |
|---|---|
| `x-uaks-provider` | The provider that answered. |
| `x-uaks-model` | The real model name sent upstream. |
| `x-uaks-attempts` | How many tries it took. |
| `x-uaks-version` | The UAKS version. |
| `retry-after` | Seconds to wait, on `429` and `503`. |

## Errors

Errors use the OpenAI shape:

```json
{
  "error": {
    "message": "Every key for this route is rate limited right now. Retry shortly.",
    "type": "rate_limit_error",
    "code": "all_keys_rate_limited",
    "attempts": [
      { "provider": "groq", "model": "llama-3.3-70b-versatile", "status": 429, "kind": "ratelimit", "skipped": null }
    ]
  }
}
```

`attempts` is present on routing failures. It never contains a key. Each attempt carries a `message` only for content refusals (the filter's reason); for every other failure the provider's own text stays in the dashboard's request log, because providers sometimes quote part of a rejected key.

| Status | Code | Meaning |
|---|---|---|
| 400 | `model_required` | The request has no `model`. |
| 401 | `missing_api_key` | No client key was sent. |
| 401 | `invalid_api_key` | Unknown or switched-off client key. |
| 403 | `model_not_allowed` | The client key may not use that model. |
| 404 | `model_not_found` | UAKS does not know the model name. |
| 413 | | The request body is too large. |
| 400 | `content_rejected` | Every provider tried refused the input on safety grounds. Retrying the same text will not help. The error names the providers and quotes the reason. |
| 429 | `client_rate_limited` | The client key hit its per-minute limit. |
| 429 | `all_keys_rate_limited` | Every key for the route is limited. |
| 502 | `all_upstreams_failed` | Every attempt failed. |
| 503 | `no_upstream_available` | Nothing is usable right now. |
| as sent | `upstream_rejected_request` | A single-target request the provider itself rejected. The provider's body is passed through. |

## `GET /v1/models`

```json
{
  "object": "list",
  "data": [
    { "id": "auto", "object": "model", "created": 1767000000, "owned_by": "uaks" },
    { "id": "groq/llama-3.3-70b-versatile", "object": "model", "created": 1767000000, "owned_by": "groq" }
  ]
}
```

Routes come first. Provider models appear as `provider/model` after the provider's model list has been fetched (**Refresh models**) or listed by hand.

## `GET /.well-known/uaks`

```json
{
  "name": "horrorxUAKS",
  "version": "0.1.0",
  "openai_base_url": "/v1",
  "endpoints": ["/v1/chat/completions", "/v1/completions", "/v1/embeddings", "/v1/images/generations", "/v1/moderations", "/v1/models"],
  "auth": "Authorization: Bearer <client key>"
}
```

## CORS

`/v1/*` answers preflight requests and sets `access-control-allow-origin` from the **Browser origins allowed** setting (`*` by default).

## Example

```bash
curl http://127.0.0.1:8787/v1/chat/completions \
  -H "Authorization: Bearer hx-YOUR_CLIENT_KEY" \
  -H "Content-Type: application/json" \
  -d '{"model": "auto", "messages": [{"role": "user", "content": "Hello"}], "stream": false}' -i
```

## Not supported

- Anthropic's native `/v1/messages` protocol.
- Multipart uploads (audio transcription).
- Providers that need per-request URL rewriting (for example Azure OpenAI deployment paths).

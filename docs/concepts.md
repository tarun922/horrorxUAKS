# How it works

horrorxUAKS sits between your agents and your AI providers. Agents see one OpenAI-compatible address and one key. Behind it, UAKS holds all your provider keys, spreads requests across them, backs off when a key is limited, and falls through to the next model or provider when something fails.

```text
 agents ──(client key)──►  horrorxUAKS  ──►  OpenRouter   key 1 · key 2 · key 3
 Buddy, scripts,           rotation          ├─►  Groq         key 1 · key 2
 any OpenAI SDK            fallback          ├─►  Gemini       key 1
                           web UI            └─►  your server  (no key)
```

## The four words

| Word | What it is |
|---|---|
| **Provider** | A service that hosts models: Groq, xAI, AIHubMix, Xiaomi MiMo, OpenRouter, your own server. |
| **Provider key** | The secret a provider gave you. A provider can hold many. UAKS keeps them encrypted and never shows them again. |
| **Route** | A model name you invent, like `auto`. It lists models to try in order. |
| **Client key** | The key your **agents** use to talk to UAKS. It starts with `hx-`. One per agent, so you can switch one off without touching the rest. |

An agent never sees a provider key. It only knows the UAKS address and its own client key.

## Which model does a request use?

The `model` field in the request decides. UAKS accepts four forms:

| You send | What happens |
|---|---|
| `auto` (a route name) | Tries the route's targets in order, or spreads load if the route says so. |
| `groq/llama-3.3-70b-versatile` | Provider id, a slash, then that provider's own model name. |
| `groq/a,openrouter/b` | A comma list is an instant fallback chain. No setup needed. |
| `gpt-4o` (a name UAKS does not know) | A 404 with a hint, or an answer from the **fallback route** if you set one in Settings. |

The fallback route is the trick for agents that hard-code model names: set it once and every unknown name is answered by your route.

## What happens when something goes wrong

Inside one target UAKS first rotates through all of that provider's keys, then moves to the next target. What it does depends on how the provider failed:

| Provider answer | Meaning | UAKS reaction |
|---|---|---|
| 429 | Rate limited | Cools that key down **for that model**, using `Retry-After` and similar headers, or an exponential backoff. Rate limits on three different models within two minutes cool the whole key. Then it tries the next key, then the next target. |
| 401 | Key invalid or revoked | Disables the key for good (this syncs to every machine) and tries the next one. |
| 402 | Out of credit | Cools the whole key down for an hour. |
| 403 | No access to that model | Cools the key down for that model for ten minutes. |
| 5xx, timeout, connection error | Provider trouble | A short cooldown. After two failures it gives up on that provider for this request. After repeated failures a circuit breaker skips the provider for a while. |
| 400, 403, 422 with a safety message | A provider's content filter refused the text | Not held against the key or the provider. UAKS tries the next target, since another provider may accept it. If every provider refuses, the client gets `400 content_rejected`. |
| 400, 404, 422 | The request itself is wrong | Not retried with other keys. With a single target the provider's error passes straight through. |
| An error hidden in a `200` stream | Some providers do this | Detected in the first chunk and treated as a failure, so fallback still works while streaming. |

If everything fails the client gets one of:

- `429` with `Retry-After` when every key is limited,
- `503` when nothing is usable right now,
- `502` when all attempts failed,
- `400` when every provider refused the input on safety grounds (retrying will not help).

The JSON error lists which provider and model were tried, never a key.

Streaming can fall back only **before the first byte** reaches the client. After that, the stream belongs to one provider.

## Key selection

Within a provider UAKS picks keys using the strategy in **Settings**:

| Strategy | Behaviour |
|---|---|
| Take turns (default) | Rotates the starting key on every request. |
| Least recently used first | Prefers the key that has rested longest. |
| Random | Random order. |
| In the order added | Always starts with your first key. |

A key that is cooling down, disabled or turned off is skipped.

## What is stored, and where

| Data | Form | Where |
|---|---|---|
| Provider keys | AES-256-GCM ciphertext | Local file, or Firebase |
| Client keys | SHA-256 hash only | Local file, or Firebase |
| Providers, routes, settings | Plain configuration | Local file, or Firebase |
| Cooldowns and the request log | In memory | Per process, never synced |
| Prompts and replies | **Never stored** | Nowhere |

[Security](security.md) has the full model and [Architecture](architecture.md) the internals.

## Response headers

Every successful API response carries:

| Header | Value |
|---|---|
| `x-uaks-provider` | The provider that answered. |
| `x-uaks-model` | The real model name sent upstream. |
| `x-uaks-attempts` | How many tries it took. |
| `x-uaks-version` | The UAKS version. |

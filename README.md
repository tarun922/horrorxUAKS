# horrorxUAKS

**Make any agent work infinitely.**

[![CI](https://github.com/tarun922/horrorxUAKS/actions/workflows/ci.yml/badge.svg)](https://github.com/tarun922/horrorxUAKS/actions/workflows/ci.yml)

**HorrorX Unified API Key System.** One OpenAI-compatible address in front of every AI provider key you own. When a key hits its limit, horrorxUAKS switches to the next key, then to the next provider, so your agent never stops.

**Documentation: <https://tarun922.github.io/horrorxUAKS/>**

```text
 your agents ──(one client key)──►  horrorxUAKS  ──►  OpenRouter   key 1 · key 2 · key 3
 Buddy, Cline, aider,               rotation         ├─►  Groq         key 1 · key 2
 any OpenAI SDK                     fallback         ├─►  Gemini       key 1
                                    web dashboard    └─►  your Ollama  (no key)
```

## Multi-model orchestration

> **`uaks/agent`** adds web search, skills and MCP tools. [Details](docs/agent.md)

> **New: `uaks/multi`** puts 2 to 3 models on the same task, with one lead writing the answer. [How it works](docs/multi-route.md)

Set your agent's model to `uaks/auto` for Fugu-like multi-model orchestration: each request goes to the models you picked for that kind of work. See [docs/auto-route.md](docs/auto-route.md).

## Why

- Free tiers and paid keys run out. Agents crash when their one key does.
- Every agent wants its own base URL, key and model name. Changing providers means editing all of them.
- Your keys end up pasted into too many places.

horrorxUAKS keeps all your keys in one encrypted place. Agents only know one address and their own revocable client key.

## Quick start

You need Node.js 18.17 or newer. There is nothing to install.

```bash
git clone https://github.com/tarun922/horrorxUAKS.git
cd REPO
node bin/uaks.js init     # creates .env with a master key and an admin token
node bin/uaks.js start
```

1. Open <http://127.0.0.1:8787/ui/> and sign in with `UAKS_ADMIN_TOKEN` from `.env`.
2. **Providers, Add provider.** Pick a service and paste its keys, one per line.
3. **Routes, Create route.** Name it `auto` and list the models to try in order.
4. Point any agent at `http://127.0.0.1:8787/v1` with the client key printed at start, and use `auto` as the model.

```bash
curl http://127.0.0.1:8787/v1/chat/completions \
  -H "Authorization: Bearer hx-YOUR_CLIENT_KEY" -H "Content-Type: application/json" \
  -d '{"model":"auto","messages":[{"role":"user","content":"Hello"}]}'
```

Back up `UAKS_MASTER_KEY` from `.env`: it encrypts every provider key.

## What it does

- **Key rotation and cooldowns.** Several keys per provider, four strategies. A rate-limited key rests for the time the provider asks, and a revoked key is disabled automatically.
- **Fallback routes.** Name a chain of models; when one fails the next answers. Works while streaming, until the first byte.
- **Streaming that holds up.** Events pass through, providers that cannot stream are converted into a proper event stream, and keep-alive comments stop tunnels from cutting a slow request.
- **52 providers built in**, plus any OpenAI-compatible URL: OpenRouter, AIHubMix, Groq, xAI, Xiaomi MiMo, Gemini, Z.ai GLM, Moonshot Kimi, MiniMax, Qwen, DeepSeek, GitHub Models, NVIDIA, Cloudflare Workers AI, Cerebras, and local runtimes like Ollama.
- **A web dashboard** to add keys, build routes, create client keys and watch traffic.
- **Client keys** per agent, revocable, with per-minute limits and model patterns.
- **Firebase sync** through your own project, so every machine shares one vault, with `uaks verify` to prove your keys are really there.
- **Encrypted at rest**: AES-256-GCM, bound to the provider's address. Prompts and replies are never stored.
- **Cloudflare tunnel** for a public address. Only the API is public.
- **Zero runtime dependencies.**

The website has the whole A to Z.

## Documentation

| | |
|---|---|
| [Getting started](docs/getting-started.md) | From nothing to a working agent in ten minutes |
| [How it works](docs/concepts.md) | Rotation, fallback and what happens on each error |
| [Recipes](docs/recipes.md) | Proven setups: free first, many accounts, local last resort |
| [Providers](docs/providers.md) | All presets with base URLs and where to get each key |
| [Connect an agent](docs/connect-agents.md) | Cline, Open WebUI, aider, LangChain, Buddy and more |
| [Firebase sync](docs/firebase.md) | Share keys between machines, verify, migrate |
| [Cloudflare tunnel](docs/cloudflare-tunnel.md) | A public address |
| [Configuration](docs/configuration.md) and [CLI](docs/cli.md) | Every setting and command |
| [HTTP API](docs/http-api.md) and [Admin API](docs/admin-api.md) | Reference |
| [Troubleshooting](docs/troubleshooting.md) | Every error message and its fix |
| [Security](docs/security.md) | What is protected and what is not |
| [FAQ](docs/faq.md) | Common questions |

All pages are in [`docs/`](docs/README.md) and are published as the project website.

## Contributing

Contributions are welcome: bug reports, new providers, docs and code. Read [CONTRIBUTING.md](CONTRIBUTING.md). Adding a provider is usually one entry in `src/providers/presets.js`.

Please follow the [Code of Conduct](CODE_OF_CONDUCT.md). Found a security problem? Do **not** open a public issue: see the [security policy](SECURITY.md).

Questions: [SUPPORT.md](SUPPORT.md). Release notes: [CHANGELOG.md](CHANGELOG.md).

## Tests

```bash
npm test
```

The suite uses Node's built-in runner and runs on Node 18, 20 and 22. It starts real HTTP servers acting as fake providers and runs the gateway against them. It covers encryption, key cooldowns and rotation, fallback (including while streaming), authentication, the admin API never leaking keys, the tunnel guard, Firebase sync and verification (against an in-memory stand-in for Firestore), every provider preset, and the repository's own docs and links.

What the automated tests do **not** cover: a real Firebase project, a real Cloudflare tunnel and real provider APIs. Before you depend on them, run `node bin/uaks.js verify` against your own Firebase project and send one request through your own tunnel.

## License

[MIT](LICENSE)

# horrorxUAKS

**HorrorX Unified API Key System.** One OpenAI-compatible endpoint in front of every provider key you own.

Put all your keys (OpenRouter, Groq, NVIDIA NIM, Gemini, Cerebras, your own Kaggle endpoint, anything that speaks the OpenAI API) in one place. Your agents talk to UAKS with a single client key. UAKS rotates keys, backs off when a key is rate limited, and falls through to the next model or provider when one fails. Keys sync between your machines through your own Firebase project, and a Cloudflare tunnel gives you a public URL.

```
 your agents ──(client key)──►  horrorxUAKS  ──►  OpenRouter  key 1 ► key 2 ► key 3
 Buddy, scripts,                 key rotation  ├─►  Groq        key 1 ► key 2
 any OpenAI SDK                  fallback      ├─►  Gemini      key 1
                                 web UI        └─►  your own    http://... (no key)
                                     ▲
                       encrypted keys sync via your Firebase project
                       public URL via a Cloudflare tunnel (optional)
```

- Zero runtime dependencies (Node 18.17+). `firebase-admin` is optional and only needed for Firebase sync.
- Provider keys are encrypted with AES-256-GCM before they are stored anywhere. Firebase only ever holds ciphertext.
- Streaming, tool calls, embeddings and vision all pass through unchanged: UAKS only swaps the model name and the key.

---

## Quick start (local, 2 minutes)

```bash
node bin/uaks.js init            # writes .env with a master key and an admin token
node bin/uaks.js start           # opens the gateway on http://127.0.0.1:8787
```

There is no install step: local use has zero dependencies. Only Firebase sync needs one extra package (`npm install firebase-admin`).

1. Open **http://127.0.0.1:8787/ui/** and sign in with `UAKS_ADMIN_TOKEN` from `.env`.
2. **Providers → Add provider.** Pick a service, paste its keys (one per line). Add as many keys as you have.
3. **Routes → Create route.** Name it `auto` and list targets in the order you want them tried.
4. The first start prints a client key (`hx-...`) once. Create more under **Clients**.
5. Point any agent at `http://127.0.0.1:8787/v1` with that client key and use `auto` as the model.

```bash
curl http://127.0.0.1:8787/v1/chat/completions \
  -H "Authorization: Bearer hx-YOUR_CLIENT_KEY" \
  -H "Content-Type: application/json" \
  -d '{"model": "auto", "messages": [{"role": "user", "content": "Hello"}]}'
```

You can skip `init`: with no configuration at all, a local run creates its own master key and admin token inside `~/.horrorx-uaks` and prints the admin token once.

---

## How requests are routed

The `model` field decides where a request goes. Any of these work:

| You send | What happens |
|---|---|
| `auto` (a route name) | Tries the route's targets in order (or spreads load, if the route says so). |
| `groq/llama-3.3-70b-versatile` | Provider id, a slash, then the provider's own model name. |
| `groq/a,openrouter/b` | A comma list is an instant fallback chain, no setup needed. |
| `gpt-4o` (unknown name) | 404 with a hint, or answered by the **fallback route** if you set one in Settings. Handy for agents that hard-code model names. |

### What UAKS does when something goes wrong

| Upstream answer | Meaning | UAKS reaction |
|---|---|---|
| 429 | Rate limited | Cools that key down **for that model**, using `Retry-After` and similar headers (or an exponential backoff). Three different models limited at once escalates to the whole key. Tries the next key, then the next target. |
| 401 | Key invalid or revoked | Disables the key for good (synced to every machine) and tries the next one. |
| 402 | Out of credit | Cools the whole key down for an hour. |
| 403 | No access to that model | Cools the key down for that model for 10 minutes. |
| 5xx, timeout, connection error | Provider trouble | Short cooldown. After two failures it gives up on that provider for this request; after repeated failures a circuit breaker skips the provider for a while. |
| 400, 404, 422 | The request itself is wrong | Not retried with other keys. With one target the upstream error is passed straight through. |
| Error hidden inside a `200` event stream | Some providers do this | Detected on the first chunk and treated as a failure, so fallback still works while streaming. |

If everything fails the client gets `429` (all keys limited, with `Retry-After`), `503` (nothing usable right now) or `502` (all attempts failed) with a JSON error listing which provider/model was tried. Provider keys never appear in errors.

Streaming can only fall back **before the first byte** reaches the client. After that, the stream is committed to one provider.

Response headers tell you what happened: `x-uaks-provider`, `x-uaks-model`, `x-uaks-attempts`.

> **New here?** Follow the step-by-step [guide](docs/GUIDE.md): getting keys, routes, Firebase, tunnel, connecting agents and troubleshooting.

---

## The web UI

Served by the gateway itself at `/ui/`. No build step, no external requests, strict Content-Security-Policy.

| Page | What it is for |
|---|---|
| **Overview** | Your endpoint, how many keys are ready, a live pulse line of traffic, and the recent request log. |
| **Providers** | Add providers and paste keys in bulk. Per key: test it, turn it off, remove it, see cooldown countdowns and the last error. Refresh a provider's model list. |
| **Routes** | Build fallback chains and try them with one click. The result shows each attempt. |
| **Clients** | Create the keys your agents use. Optional per-minute limit and allowed model patterns (`groq/*`). A new key is shown once. |
| **Connect an agent** | Copy-paste snippets for curl, Python, Node, env vars and Buddy, filled with your address. |
| **Settings** | Key strategy, timeouts, fallback route, CORS, and sync status. |

Provider keys are never sent back to the browser. The UI only ever sees the last four characters.

---

## Firebase sync

Without Firebase, everything lives in an encrypted file in `~/.horrorx-uaks/vault.json`. With Firebase, every machine you run UAKS on (laptop, Kaggle, a VPS) shares one live configuration: add a key in the UI on one machine and it is usable on all of them within a second.

### Set it up

1. Go to the [Firebase console](https://console.firebase.google.com) and create a project (you can turn Analytics off).
2. **Build → Firestore Database → Create database.** Pick a location. Start in **production mode**.
3. On the **Rules** tab, deny all client access, then **Publish**. UAKS uses the Admin SDK, which is not affected by rules, so nothing else can read your data:
   ```
   rules_version = '2';
   service cloud.firestore {
     match /databases/{database}/documents {
       match /{document=**} { allow read, write: if false; }
     }
   }
   ```
4. **Project settings (gear icon) → Service accounts → Generate new private key.** Save the JSON as `firebase-service-account.json` next to `.env`. Treat it like a password.
5. Configure and check:
   ```bash
   npm install firebase-admin
   node bin/uaks.js init --firebase      # adds the Firebase lines to .env
   node bin/uaks.js doctor               # confirms it can reach Firestore
   node bin/uaks.js start
   ```

### Proof that your keys are in Firebase

- The start banner says `Keys stored  Firebase project ..., encrypted` (or warns `this computer only, NOT in Firebase`).
- `node bin/uaks.js verify` (or Settings, **Verify where my keys are stored**) reads everything back from the Firebase servers, lists each key's Firestore path and checks it is ciphertext that decrypts with your master key and that no plain key appears anywhere.
- Every write is read back from Firebase before UAKS reports it as saved. If Firebase does not confirm, nothing is saved and you get an error.
- `UAKS_REQUIRE_FIREBASE=1` makes UAKS refuse to start unless Firebase is configured.
- Already added keys locally? `node bin/uaks.js migrate` copies the local vault into Firebase (re-sealing each key) and then verifies.

### On a second machine

Copy these three things, nothing else:

- the **same `UAKS_MASTER_KEY`** (otherwise the stored keys cannot be decrypted; UAKS refuses to start with a wrong one instead of reading garbage),
- the service-account JSON (or its base64 in `UAKS_FIREBASE_CREDENTIALS_B64`, handy for Kaggle and Colab secrets: `base64 -w0 firebase-service-account.json`),
- the same `UAKS_NAMESPACE` (default `default`). Different namespaces are separate vaults inside one Firebase project.

### What Firebase holds, and what it does not

| In Firestore | Form |
|---|---|
| Provider keys | AES-256-GCM ciphertext. The master key never leaves your machines. |
| Client keys | SHA-256 hashes only. The full key is shown once, when created. |
| Providers, routes, settings | Plain configuration (names, base URLs, model names). |
| Prompts and replies | **Never stored anywhere.** The request log keeps metadata only and lives in memory. |

A key's ciphertext is also bound to its provider id and base URL. If someone with write access to your Firestore points a provider at their own server, decryption fails and the key is not sent. Editing a base URL through UAKS re-seals the keys for you.

Cooldown state and the request log are per process and are not synced.

Firestore free-tier limits are far above what key management needs: writes only happen when you change configuration.

---

## Cloudflare tunnel

```bash
node bin/uaks.js tunnel install      # downloads cloudflared (Linux and Windows; macOS: brew install cloudflared)
node bin/uaks.js start --tunnel
```

UAKS starts `cloudflared`, reads the public address from it and prints `Public endpoint https://....trycloudflare.com/v1`. It also shows on the Overview page, and with Firebase sync the URL is published so your other machines can see it under Settings.

**Quick tunnels get a new URL every start.** For a stable address use a named tunnel on your own domain:

```bash
# create the tunnel in the Cloudflare Zero Trust dashboard and point its public hostname at http://localhost:8787
UAKS_TUNNEL_TOKEN=eyJ...   UAKS_PUBLIC_URL=https://api.example.com   node bin/uaks.js start --tunnel
```

### What is exposed through the tunnel

Only the API. While a tunnel is on, **the web UI and admin API answer only to local requests**: requests that arrive through Cloudflare (they carry `Cf-Connecting-Ip`) get a 404 or 403. To manage UAKS remotely anyway, set `UAKS_ADMIN_VIA_TUNNEL=1` and use a long admin token.

Every API call needs a client key, so a public URL alone is not enough to use your providers. Give each agent its own client key and revoke one without touching the others. Add a per-minute limit to anything you hand to someone else.

---

## Connecting agents

Anything that lets you set a **base URL** and an **API key** works.

```python
from openai import OpenAI
client = OpenAI(base_url="https://YOUR-URL/v1", api_key="hx-YOUR_CLIENT_KEY")
r = client.chat.completions.create(model="auto", messages=[{"role": "user", "content": "Hello"}])
```

```js
import OpenAI from "openai";
const client = new OpenAI({ baseURL: "https://YOUR-URL/v1", apiKey: "hx-YOUR_CLIENT_KEY" });
```

```bash
# agents that read the standard variables
export OPENAI_BASE_URL=https://YOUR-URL/v1
export OPENAI_API_KEY=hx-YOUR_CLIENT_KEY
```

- `GET /v1/models` lists your routes and every provider model UAKS knows about, so model pickers work.
- `GET /.well-known/uaks` is a public discovery document. `GET /health` is a public health check.
- Supported endpoints: `chat/completions`, `completions`, `embeddings`, `images/generations`, `moderations`. The client key can be sent as `Authorization: Bearer ...` or `x-api-key`.
- Browsers can call it too (CORS is configurable in Settings).

### Buddy

Buddy has a **proxy** provider for exactly this (`providers.proxy`: a base URL, a model and `PROXY_KEY`). Set the base URL to `https://YOUR-URL/v1`, `protocol` to `openai`, `model` to your route name (for example `auto`), and put your client key in `PROXY_KEY`. Then every key rotation and fallback decision happens in UAKS instead of inside the agent.

### Providers that are not OpenAI-compatible

UAKS speaks the OpenAI API on both sides. Providers with an OpenAI-compatible layer work as presets (Gemini and Anthropic are included, with that caveat). A native Anthropic `/v1/messages` front door and native-protocol upstreams are not built yet.

---

## Command line

```
node bin/uaks.js init [--firebase]            create .env with a master key and admin token
node bin/uaks.js start [--tunnel] [--port N] [--host H]
node bin/uaks.js doctor                       checks Node, storage, Firebase, cloudflared
node bin/uaks.js verify                       proves where keys are stored (reads them back from Firebase)
node bin/uaks.js migrate [--overwrite]        copies the local vault into Firebase
node bin/uaks.js presets                      every built-in provider and where to get its key
node bin/uaks.js provider add <preset> [--name N] [--url U] [--keys "k1,k2"]
node bin/uaks.js provider list
node bin/uaks.js key add <provider> <key...>
node bin/uaks.js client new [label] [--rpm N]   prints the client key once
node bin/uaks.js status
node bin/uaks.js tunnel install
```

CLI changes show up in a running server within a couple of seconds. Add `bin` to your path with `npm link` to type `uaks` instead.

There are **52 built-in presets** (OpenRouter, AIHubMix, Groq, xAI, Xiaomi MiMo, Z.ai GLM, Moonshot Kimi, MiniMax, Qwen, DeepSeek, Gemini, GitHub Models, NVIDIA, Cloudflare Workers AI, Cerebras, SambaNova, Mistral, Together, Fireworks, Novita, local runtimes and more). `node bin/uaks.js presets` lists them with a link to each provider's key page, and [docs/PROVIDERS.md](docs/PROVIDERS.md) has the full table. Base URLs marked *checked* were compared with the provider's own docs on 2026-12-04; the others are from memory, so if one returns 404, compare it with the provider's docs and edit it in the UI. A provider with **No key** (Ollama, LM Studio, your own endpoint) needs no key at all.

## Configuration

All settings are environment variables, read from `.env` in the working directory and from `<data dir>/.env`.

| Variable | Default | Meaning |
|---|---|---|
| `UAKS_MASTER_KEY` | created locally | Encrypts provider keys. **Required with Firebase.** Back it up. |
| `UAKS_ADMIN_TOKEN` | created locally | Password for the UI and admin API. |
| `UAKS_PORT`, `UAKS_HOST` | `8787`, `127.0.0.1` | Listen address. Use `0.0.0.0` for Docker or a LAN. |
| `UAKS_DATA_DIR` | `~/.horrorx-uaks` | Local vault and helper files. |
| `UAKS_STORE` | `file`, or `firestore` when Firebase variables exist | Where configuration lives. |
| `UAKS_FIREBASE_CREDENTIALS` / `_B64` | | Service-account JSON path, or the same JSON as base64. |
| `UAKS_FIREBASE_PROJECT_ID` | from the JSON | Override the project id. |
| `UAKS_NAMESPACE` | `default` | Separate vaults inside one Firebase project. |
| `UAKS_INSTANCE` | hostname | Name shown for this machine. |
| `UAKS_TUNNEL`, `UAKS_TUNNEL_TOKEN`, `UAKS_PUBLIC_URL`, `UAKS_CLOUDFLARED` | | Tunnel options (see above). |
| `UAKS_ADMIN_VIA_TUNNEL` | off | Allow the UI through the tunnel. |
| `UAKS_REQUIRE_FIREBASE` | off | Refuse to start unless Firebase is configured. |
| `UAKS_LOCAL_MASTER_KEY` | | Only for `migrate`: master key of the old local vault, if different. |

Routing behaviour (key strategy, attempts per provider, timeouts, fallback route, CORS) is changed in the UI under **Settings** and synced like everything else.

## Admin API

Everything the UI does is a plain JSON API under `/admin/api`, authenticated with `Authorization: Bearer <admin token>`. Useful for scripting: `GET /state`, `POST /providers` (with `keys`), `POST /providers/:id/keys`, `PATCH /keys/:id`, `POST /keys/:id/test`, `POST /clients`, `PUT /aliases/:name`, `PUT /settings`, `GET /stats`, `POST /try`. Provider keys are write-only: no endpoint returns them.

Eight wrong admin tokens from one address lock it out for five minutes.

---

## Running on Kaggle, Colab or a server

```bash
# Node 18.17 or newer is required
npm install firebase-admin
export UAKS_MASTER_KEY=...  UAKS_FIREBASE_CREDENTIALS_B64=...  UAKS_NAMESPACE=default
export UAKS_ADMIN_TOKEN=...  UAKS_INSTANCE=kaggle
node bin/uaks.js tunnel install
node bin/uaks.js start --tunnel
```

Keep the master key, Firebase credentials and admin token in the platform's secrets, not in the notebook.

## Security notes

- Provider keys: AES-256-GCM, key derived from `UAKS_MASTER_KEY` with scrypt. Stored and synced only as ciphertext, bound to provider id and base URL.
- Client keys: stored as SHA-256 hashes. Constant-time comparison for the admin token.
- The admin API never returns provider keys. Errors never contain them.
- Prompts and replies are not logged or stored.
- The UI is served with `script-src 'self'` and no inline code.
- **Whoever has both your Firebase service account and your master key can read your provider keys.** Whoever has only the service account can read ciphertext and change configuration, but cannot decrypt keys or redirect them (see the binding note above). Rotate the service-account key in Firebase if it leaks.
- If you lose the master key the stored keys cannot be recovered. Re-add them under a new vault (use a new `UAKS_NAMESPACE`).

## Tests

```bash
npm test
```

57 tests cover: encryption and tamper detection, key cooldowns and escalation, rotation across keys, fallback across providers, streaming (including errors hidden in a 200 stream and client disconnects), auth and rate limits, the admin API never leaking secrets, the tunnel guard, the local encrypted store, two UAKS instances syncing through a fake Firestore, every provider preset, and the Firebase guarantees (every write read back, stored keys verified as ciphertext, local-to-Firebase migration).

What is **not** covered automatically: a real Firebase project (Firebase sync is tested against an in-memory stand-in for Firestore, so the first time you use it on your own project, run `node bin/uaks.js verify` and look at the documents in the Firebase console), a real Cloudflare tunnel, and real provider APIs. The code paths were exercised with the real `firebase-admin` SDK and the real `cloudflared` binary only as far as startup and error handling; run `node bin/uaks.js doctor` against your own Firebase project and send one request through your own tunnel before you depend on it.

## Not built yet

- Native Anthropic `/v1/messages` endpoint and non-OpenAI upstream protocols.
- Token and cost quotas per client; request history that survives a restart.
- Syncing cooldown state between machines.
- Signed configuration (today, write access to Firestore lets someone change routes and settings, though not steal keys).

## Layout

```
bin/uaks.js        command line
src/app.js         providers, keys, clients, routes, auth, vault
src/core/router.js model resolution, key rotation, fallback, streaming
src/core/pool.js   key health: cooldowns, escalation, circuit breaker
src/store/         file store and Firestore store
src/server.js      HTTP server (OpenAI API, UI, admin API)
src/tunnel.js      cloudflared supervisor and installer
web/               the web UI
docs/              GUIDE.md (step by step) and PROVIDERS.md (generated)
scripts/           regenerates docs/PROVIDERS.md from the presets
test/              tests;  testkit/ holds fakes and a demo seeder
```

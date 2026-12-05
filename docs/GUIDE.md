# horrorxUAKS guide

A step-by-step guide from zero to "all my agents use one endpoint". Read it top to bottom once, then use the headings as a reference.

**Contents**

1. [The four words you need](#1-the-four-words-you-need)
2. [Install and first start](#2-install-and-first-start)
3. [Get provider keys](#3-get-provider-keys)
4. [Add providers and keys](#4-add-providers-and-keys)
5. [Make routes (fallback chains)](#5-make-routes-fallback-chains)
6. [Create a client key and connect an agent](#6-create-a-client-key-and-connect-an-agent)
7. [Sync with Firebase](#7-sync-with-firebase)
8. [Get a public URL with Cloudflare](#8-get-a-public-url-with-cloudflare)
9. [Keep it running](#9-keep-it-running)
10. [When something goes wrong](#10-when-something-goes-wrong)
11. [Looking after your keys](#11-looking-after-your-keys)

---

## 1. The four words you need

| Word | What it is |
|---|---|
| **Provider** | A service that has models: Groq, xAI, AIHubMix, Xiaomi MiMo, OpenRouter, your own server. |
| **Provider key** | The secret key a provider gave you. You can add many per provider. UAKS keeps them encrypted and never shows them again. |
| **Route** | A model name you invent, like `auto`. It lists models to try in order. |
| **Client key** | The key your **agents** use to talk to UAKS. It starts with `hx-`. One per agent, so you can switch one off without touching the rest. |

Your agent never sees a provider key. It only knows the UAKS address and its own client key.

---

## 2. Install and first start

You need Node.js 18.17 or newer (`node -v` shows it). There is nothing to install.

```bash
cd horrorx-uaks
node bin/uaks.js init       # creates .env with a master key and an admin token
node bin/uaks.js start
```

The terminal prints:

- the **web UI** address, `http://127.0.0.1:8787/ui/`,
- your first **client key** (shown once, copy it now),
- if `init` was skipped, a generated admin token.

Open the UI and sign in with `UAKS_ADMIN_TOKEN` from `.env`.

> **Back up `UAKS_MASTER_KEY`.** It encrypts every provider key. If you lose it, the stored keys cannot be recovered.

Check your setup any time with `node bin/uaks.js doctor`.

---

## 3. Get provider keys

Every provider has a page where you create a key. The full list with links is in [PROVIDERS.md](PROVIDERS.md), or run `node bin/uaks.js presets`. Here are the first ones step by step.

### AIHubMix (one key, many vendors)

1. Create an account at [aihubmix.com](https://aihubmix.com) and open the console at [console.aihubmix.com](https://console.aihubmix.com/).
2. Create an API key in the console.
3. In UAKS pick the **AIHubMix** preset. Base URL: `https://aihubmix.com/v1`.
4. Use model names as AIHubMix lists them (for example `gpt-4o-mini`). Some models are marked free; their limits are small.

### Xiaomi MiMo

1. Go to [platform.xiaomimimo.com](https://platform.xiaomimimo.com/#/console/api-keys). Sign in with a **Xiaomi account** (register at id.mi.com if you do not have one). Only personal accounts can sign in.
2. Open **API Keys** and create a key. It starts with `sk-`. Copy it right away.
3. In UAKS pick **Xiaomi MiMo (pay as you go)**. Base URL: `https://api.xiaomimimo.com/v1`. Example model: `mimo-v2.6-pro`.
4. If you bought a **Token Plan** instead, your key starts with `tp-` or `ttp-` and has its **own Base URL** on the Token Plan page. Use the **Xiaomi MiMo (Token Plan)** preset and paste the Base URL from your plan page if it differs.

### Groq

1. Sign in at [console.groq.com](https://console.groq.com/keys) and choose **Create API Key**.
2. Preset **Groq**. Base URL: `https://api.groq.com/openai/v1`. Example model: `llama-3.3-70b-versatile`.
3. The free tier has per-model rate limits. Create keys on more than one account and add them all: UAKS rotates between them when one is limited.

### xAI (Grok)

1. Sign in at [console.x.ai](https://console.x.ai) and create an API key.
2. Preset **xAI (Grok)**. Base URL: `https://api.x.ai/v1`. Example model: `grok-4.1-fast`.

### Others

OpenRouter, Gemini, GitHub Models, NVIDIA, Cloudflare Workers AI, Cerebras, SambaNova, Mistral, Z.ai GLM, Moonshot Kimi, MiniMax, Qwen, DeepSeek, Together, Fireworks, and more, plus local runtimes like Ollama, are listed in [PROVIDERS.md](PROVIDERS.md) with the key page for each.

**Two presets need one extra step.**
Cloudflare Workers AI needs your account id in the Base URL (replace `{ACCOUNT_ID}`), and its key is an API token with the Workers AI permission. The form reminds you, and UAKS refuses a Base URL that still contains `{...}`.

**Tips for free tiers.** Free tiers have small limits. Using several accounts per provider and putting free providers first in a route is the whole point of UAKS. Use each provider's terms as your guide for how many accounts are acceptable.

---

## 4. Add providers and keys

### In the web UI

1. **Providers → Add provider.**
2. Choose a **Service**. The Base URL and name fill in. The note under the list says whether the URL was checked against the provider's docs or is from memory.
3. Paste your keys, **one per line**. Duplicates are skipped.
4. Click **Add provider**. UAKS fetches the provider's model list in the background.

On the provider's row you can:

- **Test** a key: a cheap live check (it calls the provider's model list).
- **Turn off** a key without deleting it.
- **Add keys** later, **Refresh models**, **Edit** the Base URL, headers or model list.

Key states:

| State | Meaning |
|---|---|
| Active | Will be used. |
| Cooling down 1:25 | The provider limited it. UAKS skips it until the timer ends. |
| Disabled | Switched off by you, or the provider said the key is invalid (HTTP 401). |

### From the command line

Handy for scripts and servers without a browser:

```bash
node bin/uaks.js presets                                    # see all preset ids
node bin/uaks.js provider add groq --keys "gsk_aaa,gsk_bbb"
node bin/uaks.js provider add xiaomi-mimo --keys "sk-..."
node bin/uaks.js provider add custom --name "My Kaggle" --url https://xyz.trycloudflare.com/v1 --keys "abc"
node bin/uaks.js key add groq gsk_ccc                       # add one more key later
node bin/uaks.js status
```

Provider keys typed on a command line stay in your shell history. For anything sensitive, use the web UI.

---

## 5. Make routes (fallback chains)

A route gives every agent one stable model name that survives rate limits and outages.

1. **Routes → Create route.**
2. Name it, for example `auto`.
3. Choose a strategy:
   - **Try targets in order**: always start with target 1, fall through to the next on failure.
   - **Spread requests across targets**: rotate the starting target so load is shared.
4. Add targets: pick a provider and type the model name. After **Refresh models** the field suggests names.
5. Save, then press **Try** to send a test message. The result shows which target answered and every attempt on the way.

Inside one target, UAKS first rotates through all of that provider's keys, then moves to the next target.

### Recipes

Model names below are examples and change often. Use the names from your own **Refresh models** list.

**Free first, paid last (`free-chat`).** Order: Groq, Cerebras, Gemini, an OpenRouter `:free` model, then a cheap paid model.

**Coding (`coder`).** Order: your best coding model first (for example Z.ai GLM, Moonshot Kimi or DeepSeek), then two alternatives from different providers.

**Same open model on three hosts (`llama`).** Strategy **Spread**: the same model on Groq, Cerebras and Together. Three hosts means three sets of limits.

**Agents that hard-code `gpt-4o`.** Settings → **Route for unknown model names** → choose a route such as `auto`. Any model name UAKS does not know is answered by that route instead of an error.

### Without creating a route

The model field also accepts:

- `groq/llama-3.3-70b-versatile`: a specific provider and model.
- `groq/llama-3.3-70b-versatile,xai/grok-4.1-fast`: a comma list is an instant fallback chain.

---

## 6. Create a client key and connect an agent

1. **Clients → New client key.** Give it a name such as "Buddy on laptop". Optionally set a per-minute limit and allowed models (use `*` as a wildcard, like `groq/*`).
2. Copy the key from the dialog. **It is shown only once.**
3. In your agent, set:
   - **Base URL:** `http://127.0.0.1:8787/v1` (or your public URL plus `/v1`, see section 8)
   - **API key:** the `hx-...` client key
   - **Model:** a route name such as `auto`

The **Connect an agent** page shows ready-made snippets with your real address filled in.

### Common tools

| Tool | Where to put it |
|---|---|
| OpenAI SDK (Python, Node) | `base_url` / `baseURL` and `api_key` / `apiKey` in the client constructor. |
| Anything reading env vars | `OPENAI_BASE_URL=.../v1` and `OPENAI_API_KEY=hx-...`. Older tools use `OPENAI_API_BASE`. |
| Cline | API Provider **OpenAI Compatible**: Base URL, API Key, Model ID. |
| Open WebUI | Admin Panel, Settings, Connections, OpenAI: add a connection with the URL (ending in `/v1`) and key. |
| aider | `OPENAI_API_BASE` and `OPENAI_API_KEY`, and a model written as `openai/auto`. |
| LangChain | `ChatOpenAI(base_url=".../v1", api_key="hx-...", model="auto")`. |
| n8n and similar | OpenAI credentials with a custom base URL. |
| **Buddy** | `providers.proxy.baseUrl` = `.../v1`, `protocol` = `openai`, `model` = your route, and your client key as `PROXY_KEY`. |

Some editors send requests from the vendor's servers instead of your computer. For those, `127.0.0.1` cannot work: use the public URL from section 8.

**Not supported yet:** tools that speak only Anthropic's native `/v1/messages` protocol (for example Claude Code). UAKS exposes the OpenAI API.

### Check it from a terminal

```bash
curl http://127.0.0.1:8787/v1/models -H "Authorization: Bearer hx-YOUR_KEY"
curl http://127.0.0.1:8787/v1/chat/completions \
  -H "Authorization: Bearer hx-YOUR_KEY" -H "Content-Type: application/json" \
  -d '{"model":"auto","messages":[{"role":"user","content":"Say hi"}]}' -i
```

The `-i` flag shows the headers `x-uaks-provider`, `x-uaks-model` and `x-uaks-attempts`, which tell you who answered and how many tries it took.

---

## 7. Sync with Firebase

Do this when you want the same keys on several machines (laptop, Kaggle, a server), or a copy that survives losing your laptop.

1. Open [console.firebase.google.com](https://console.firebase.google.com) and **Add project** (Analytics can stay off).
2. **Build, Firestore Database, Create database.** Choose a location and **production mode**.
3. Open the **Rules** tab, replace the rules with the lock-everything version below, and **Publish**. UAKS uses the Admin SDK, which ignores rules, so this only blocks everyone else:
   ```
   rules_version = '2';
   service cloud.firestore {
     match /databases/{database}/documents {
       match /{document=**} { allow read, write: if false; }
     }
   }
   ```
4. Click the **gear icon, Project settings, Service accounts, Generate new private key.** A JSON file downloads. Save it as `firebase-service-account.json` in the UAKS folder. Treat it like a password and never commit it (`.gitignore` already skips it).
5. Run:
   ```bash
   npm install firebase-admin
   node bin/uaks.js init --firebase
   node bin/uaks.js doctor
   ```
   `doctor` should show a line like `connected to Firestore project my-project in 600 ms`.
6. Start as usual. The Settings page now says **Firebase**.

### Check that your keys are really in Firebase

Do not take it on faith. There are four ways to see it:

1. **The start banner.** When UAKS starts it prints either `Keys stored  Firebase project my-project, namespace default, encrypted` or `Keys stored  this computer only, NOT in Firebase`. The second line means Firebase is not configured.
2. **`node bin/uaks.js verify`.** It writes a test document to Firebase, reads everything back **from the Firebase servers** (not from a local copy) and lists every provider key with its Firestore path, whether it is encrypted and whether it decrypts with your master key. It exits with an error if anything is wrong, including a plain-text copy of a key anywhere in the cloud data.
3. **The web UI.** Settings, then **Verify where my keys are stored**: the same check, as a table.
4. **The Firebase console.** Firestore Database, Data, collection `uaks_default_keys` (the namespace is part of the name). Open a document: `sealed` starts with `v1:` and is unreadable. Your real key must not appear anywhere.

Every time you add or change a key, UAKS asks Firebase to hand the document back before it says "saved". If Firebase does not confirm, you get an error and nothing is saved, so a "saved to Firebase" message in the UI is a confirmed write.

To make sure UAKS can never silently fall back to storing keys only on your computer, put `UAKS_REQUIRE_FIREBASE=1` in `.env`: UAKS then refuses to start unless Firebase is configured.

### Moving the keys you already added locally

Keys added before you switched to Firebase live in the local vault. Copy them across:

```bash
node bin/uaks.js init --firebase      # if you have not yet
node bin/uaks.js migrate              # copies providers, keys, client keys, routes and settings
```

Provider keys are decrypted with the local master key and sealed again for Firebase, so nothing is sent in plain text. The command finishes by running the same check as `verify`. It skips anything that already exists in Firebase; add `--overwrite` to replace. If your local vault used a different master key than `UAKS_MASTER_KEY`, set `UAKS_LOCAL_MASTER_KEY` to the old one for the run.

### The second machine

Copy exactly three things:

1. the same `UAKS_MASTER_KEY`,
2. the service-account JSON (or its base64: `base64 -w0 firebase-service-account.json`, put in `UAKS_FIREBASE_CREDENTIALS_B64`),
3. the same `UAKS_NAMESPACE` (default `default`).

Add a key in the UI on one machine: it appears on the other within a second or so. Disabling a key (for example after a 401) syncs too. Cooldown timers and the request log stay per machine.

---

## 8. Get a public URL with Cloudflare

A public URL lets agents on other machines (or hosted tools) reach your UAKS.

```bash
node bin/uaks.js tunnel install     # downloads cloudflared (macOS: brew install cloudflared)
node bin/uaks.js start --tunnel
```

After a few seconds the terminal prints `Public endpoint https://something.trycloudflare.com/v1`. Use that as the Base URL.

- A **quick tunnel** gets a **new address every time** you start. Fine for testing.
- For a **stable address**, create a named tunnel in the Cloudflare Zero Trust dashboard, point its public hostname at `http://localhost:8787`, then start with:
  ```bash
  UAKS_TUNNEL_TOKEN=eyJ...  UAKS_PUBLIC_URL=https://api.yourdomain.com  node bin/uaks.js start --tunnel
  ```
- With Firebase sync, each machine publishes its current tunnel address; see **Settings, Gateways sharing this vault**.

**What is public:** only the API, and every call needs a client key. The web UI and admin API answer **only local requests** while a tunnel is on. To manage UAKS from your phone anyway, set `UAKS_ADMIN_VIA_TUNNEL=1` and use a long admin token.

Hand each agent its own client key, with a per-minute limit for anything shared with other people.

---

## 9. Keep it running

- **Foreground:** just leave `node bin/uaks.js start --tunnel` running in a terminal.
- **Background (Linux/macOS):** `nohup node bin/uaks.js start --tunnel > uaks.log 2>&1 &`, or a process manager such as pm2: `pm2 start bin/uaks.js --name uaks -- start --tunnel`.
- **Kaggle / Colab:** keep the master key, Firebase credentials and admin token in the platform's secrets, install Node 18+, then:
  ```bash
  npm install firebase-admin
  node bin/uaks.js tunnel install
  UAKS_INSTANCE=kaggle node bin/uaks.js start --tunnel
  ```
  Print the public endpoint from the logs and use it from your other machines.
- A **restart** loses only cooldown timers and the request log. Keys, routes and client keys are stored.

---

## 10. When something goes wrong

Start with `node bin/uaks.js doctor`, then the **Recent requests** table on Overview: the red line under a request says why it failed.

### What your agent sees

| Response | Meaning | What to do |
|---|---|---|
| 401 `missing_api_key` / `invalid_api_key` | No client key, wrong key, or the client is switched off. | Use an active `hx-...` key from the Clients page. |
| 403 `model_not_allowed` | This client key is limited to certain models. | Edit the client or use another key. |
| 404 `model_not_found` | UAKS does not know that model name. | Use a route name, or `provider/model`. Or set a fallback route in Settings. |
| 429 `all_keys_rate_limited` | Every key for that route is limited. Includes `Retry-After`. | Wait, add keys, or add another provider to the route. |
| 429 `client_rate_limited` | This client key hit its per-minute limit. | Raise the limit on the Clients page. |
| 503 `no_upstream_available` | Nothing is usable right now (all keys off or cooling down). | Check the Providers page for disabled keys. |
| 502 `all_upstreams_failed` | Every attempt failed. The error lists which provider and status. | Open the Recent requests row. |
| Upstream 4xx on a single model | The provider rejected the request itself. | The provider's message is passed through. Fix the request. |

### In the UI and CLI

| Problem | Fix |
|---|---|
| A provider answers **404** | The Base URL is wrong. Compare it with the provider's docs and edit it. Remember: it ends just before `/chat/completions`. |
| **Test** says the provider has no model list endpoint | Normal for some providers (for example Perplexity). Type model names by hand. |
| A key shows **Disabled (HTTP 401)** | The provider rejected it: revoked, mistyped, or the wrong kind of key (for example a Coding Plan key on the general endpoint). Add the right key, delete the old one. |
| `A provider key could not be decrypted` | The master key is wrong, or someone changed the provider's Base URL outside UAKS. Use the original master key, or re-add the keys. |
| `UAKS_MASTER_KEY does not match the vault` | You started with a different master key than the one that created the vault. |
| `Could not reach Firebase within 20 s` | No internet, wrong project, or Firestore not created yet (step 2 of section 7). |
| `Firebase did not confirm the write` | Firebase accepted the request but cannot read the document back (rules, quota or a wrong project). Nothing was saved. Run `node bin/uaks.js verify` for details. |
| `PERMISSION_DENIED` from Firebase | The service account belongs to another project, or the Firestore API is not enabled. |
| `cloudflared not found` | Run `node bin/uaks.js tunnel install`. |
| Tunnel URL keeps changing | Use a named tunnel (section 8). |
| Port already in use | `node bin/uaks.js start --port 8788`. |
| Can't open the UI through the tunnel | By design. Open `http://127.0.0.1:8787/ui/` on the machine that runs UAKS. |
| Eight wrong admin tokens | Locked out for five minutes. Wait. |

---

## 11. Looking after your keys

- **A provider key leaked:** revoke it at the provider, then in UAKS add the new key and **Remove** the old one. Nothing else changes: agents keep using their client keys.
- **A client key leaked or an agent is retired:** Clients, **Turn off** or **Remove**. Only that agent is affected.
- **New laptop:** install UAKS, copy `.env` (master key and admin token) and the Firebase JSON, start. Everything is already there.
- **Backups:** keep `UAKS_MASTER_KEY` in a password manager. With Firebase your configuration already lives in the cloud; without it, back up `~/.horrorx-uaks/vault.json` together with the master key.
- **Rotate the Firebase service account** in the Firebase console if the JSON file ever leaks. Provider keys stay safe as long as the master key was not leaked with it.
- **Updating UAKS:** replace the folder, keep `.env` and your data folder.
- **Providers change URLs and model names.** If something that worked yesterday returns 404, edit the Base URL or model name. Both are plain fields in the UI.

Prompts and replies are never stored by UAKS. The request log keeps only the time, client, model, status, duration and token count, in memory.

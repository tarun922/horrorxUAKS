# Getting started

This page takes you from nothing to an agent that talks to horrorxUAKS, in about ten minutes. Each later page goes deeper; this one is the shortest path.

## What you need

- **Node.js 18.17 or newer.** Check with `node -v`. There is nothing to install: horrorxUAKS has no runtime dependencies.
- **At least one provider key.** Any provider in the [providers list](providers.md) works. Groq, Gemini and OpenRouter all have free tiers.
- A terminal and a browser.

## 1. Get the code and start it

```bash
git clone https://github.com/tarun922/horrorxUAKS.git
cd horrorxUAKS
node bin/uaks.js init       # writes .env with a master key and an admin token
node bin/uaks.js start
```

When it starts, the terminal prints three things:

```text
horrorxUAKS 0.1.0
Keys stored    this computer only, NOT in Firebase  (see docs/firebase.md)
Web UI          http://127.0.0.1:8787/ui/
Local endpoint  http://127.0.0.1:8787/v1

First client key (shown once): hx-xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
```

Copy the **client key** now. It is the key your agents use, and it is shown only this once. You can create more later.

> **Back up `UAKS_MASTER_KEY`** from `.env`. It encrypts every provider key. If you lose it, the stored keys cannot be recovered.

## 2. Add a provider and its keys

1. Open <http://127.0.0.1:8787/ui/> and sign in with `UAKS_ADMIN_TOKEN` from `.env`.
2. Go to **Providers**, then **Add provider**.
3. Pick a service. The base URL fills in. The note under the list says where to get a key and whether the URL was checked against the provider's docs.
4. Paste your keys, **one per line**. Add as many as you have; that is the whole point.

Prefer the terminal?

```bash
node bin/uaks.js presets                                   # every built-in provider
node bin/uaks.js provider add groq --keys "gsk_aaa,gsk_bbb"
```

## 3. Make a route

A route is a model name you invent. It lists models to try in order.

1. Go to **Routes**, then **Create route**.
2. Name it `auto`.
3. Add targets, for example Groq first and Gemini second. Type the model names exactly as the provider lists them (press **Refresh models** on the provider to see them).
4. Save, then press **Try**. The result shows which target answered and every attempt on the way.

## 4. Point an agent at it

Any tool that lets you set a base URL and an API key works:

```bash
curl http://127.0.0.1:8787/v1/chat/completions \
  -H "Authorization: Bearer hx-YOUR_CLIENT_KEY" \
  -H "Content-Type: application/json" \
  -d '{"model":"auto","messages":[{"role":"user","content":"Say hi"}]}' -i
```

The response headers `x-uaks-provider`, `x-uaks-model` and `x-uaks-attempts` tell you who answered and how many tries it took.

In an SDK:

```python
from openai import OpenAI
client = OpenAI(base_url="http://127.0.0.1:8787/v1", api_key="hx-YOUR_CLIENT_KEY")
reply = client.chat.completions.create(model="auto", messages=[{"role": "user", "content": "Hello"}])
print(reply.choices[0].message.content)
```

See [Connect an agent](connect-agents.md) for Cline, Open WebUI, aider, LangChain, Buddy and more.

## 5. Check your setup

```bash
node bin/uaks.js doctor
```

It checks your Node version, your master key, the storage backend, Firebase (if configured) and `cloudflared`.

## Where to go next

| I want to... | Read |
|---|---|
| Understand what happens when a key runs out | [How it works](concepts.md) |
| Copy a proven setup | [Recipes](recipes.md) |
| Keep my keys on every machine | [Firebase sync](firebase.md) |
| Reach it from outside my computer | [Cloudflare tunnel](cloudflare-tunnel.md) |
| Run it all the time | [Deployment](deployment.md) |
| Fix an error | [Troubleshooting](troubleshooting.md) |

# FAQ

## Basics

**What is horrorxUAKS?**
A gateway that sits in front of all your AI provider keys. Your agents talk to one OpenAI-compatible address with one key. UAKS rotates keys, backs off when one is limited, and falls through to the next model or provider.

**Is it a hosted service?**
No. You run it yourself. There is no horrorxUAKS cloud, no account and no telemetry. If you use Firebase it is **your** Firebase project.

**What does it cost?**
The software is free. You pay your providers whatever they charge, and many have free tiers. Firebase's free tier is far above what key management needs.

**What does the name mean?**
HorrorX Unified API Key System.

## Using it

**Which agents and tools work?**
Anything that lets you set an OpenAI base URL and API key. See [Connect an agent](connect-agents.md).

**Does it work with Claude Code?**
Not yet. Claude Code speaks Anthropic's native `/v1/messages` protocol and UAKS exposes the OpenAI API. You can still use Anthropic models through UAKS with tools that speak the OpenAI API, via the Anthropic compatibility layer, OpenRouter or AIHubMix.

**Can I use local models?**
Yes. Ollama, LM Studio, llama.cpp, vLLM and Jan are built-in presets and need no key. A local model makes a good last target in a route.

**How many providers are supported?**
52 built-in presets, plus **Custom** for anything that serves `/chat/completions` in the OpenAI format. See [Providers](providers.md).

**Can I add several keys to one provider?**
Yes, as many as you like. That is the main use. Check each provider's terms about multiple accounts.

**What if a provider is not in the list?**
Pick **Custom**, paste its base URL and your keys.

**Do streaming, tool calls and vision work?**
Yes. UAKS changes only the model name and the key and forwards everything else.

## Keys and security

**Where are my keys stored?**
Encrypted with AES-256-GCM, in a local file or in your Firebase project. Run `node bin/uaks.js verify` to see for yourself. See [Firebase sync](firebase.md).

**Can someone read my keys from Firebase?**
Firebase holds only ciphertext. Reading it needs your master key. Even with write access to your Firestore, an attacker cannot redirect a key to another server. See [Security](security.md).

**Does it log my prompts?**
No. The request log keeps time, client, model, status, duration and token count, in memory.

**What if I lose the master key?**
Stored provider keys cannot be recovered. Start a new vault and add the keys again. Keep the master key in a password manager.

**What if a provider key leaks?**
Revoke it at the provider, then add the new one in UAKS and remove the old one. Agents are unaffected because they use client keys.

**Why did my keys disappear when I turned on Firebase?**
They did not. Firebase is a separate vault and starts empty, while your keys are still in the local vault on your computer. UAKS now imports them automatically on start when Firebase is empty, and shows an **Import into Firebase** button in Settings otherwise. See [Firebase sync](firebase.md#you-already-had-keys-before-turning-on-firebase).

**Can I use Kaggle's benchmark models (the Kaggle Model Proxy) through horrorxUAKS?**
No, and that is deliberate. According to the comments in Kaggle's own open-source SDK, the Model Proxy token is made for developing Kaggle Benchmarks locally: it expires after two hours, needs a verified account (identity and phone), is limited to the benchmark models, and each user can have only one active token. Collecting tokens from several accounts and rotating them when one runs out of quota would defeat exactly those limits, and could cost you the accounts. Use the Model Proxy for what it is for, through `kaggle benchmarks auth` and the `kaggle-benchmarks` library. For agents, use providers that offer free tiers (see [Providers](providers.md)), or a model you host yourself and add as a **Custom** provider.

## Setup

**Do I need Firebase?**
No. Without it, keys live in an encrypted file on your computer. Firebase adds sync between machines and a cloud copy.

**Do I need Cloudflare?**
No. It is only for a public address. Without it, UAKS listens on `127.0.0.1`.

**Does the tunnel address change?**
A quick tunnel gets a new address every start. A named tunnel on your own domain is stable. See [Cloudflare tunnel](cloudflare-tunnel.md).

**Which Node.js versions?**
18.17 and newer. The test suite runs on Node 18, 20 and 22.

**Which operating systems?**
Linux is tested. macOS and Windows should work because the code uses only Node's standard library, but they are not covered by the project's own tests yet.

**Is there a Docker image?**
Not yet. See [Deployment](deployment.md) for pm2 and systemd examples.

**Why no runtime dependencies?**
It keeps installs instant, makes the code easy to audit, and means there is nothing to patch in a supply chain. `firebase-admin` is optional and only loaded for Firebase sync.

## Behaviour

**Why is a key "cooling down"?**
The provider rate limited it. UAKS skips it until the timer ends and uses your other keys. It is working as designed.

**Why was a key disabled?**
The provider rejected it with HTTP 401. Check the key on the provider's site. Turning it back on in the UI makes UAKS try it again.

**Why do I see "input rejected by content safety screening"?**
That text comes from a provider, not from UAKS (which has no content filter). A provider's safety filter refused the prompt. The dashboard's request log lists every attempt, so you can see which provider said it. UAKS tries the next provider in the route; if all of them refuse, your agent gets `400 content_rejected` so it does not retry. Change the prompt, or put a provider with a looser filter first. See [Troubleshooting](troubleshooting.md).

**Why did my agent get a 404 `model_not_found`?**
UAKS does not know the model name. Use a route name or `provider/model`, or set a fallback route in Settings.

**Does streaming work?**
Yes. Events pass straight through, with `stream_options` forwarded. If a provider cannot stream, UAKS converts its finished answer into events so your client still gets a stream. While a provider is slow it sends keep-alive comments so tunnels do not cut the connection. See [HTTP API](http-api.md#streaming).

**Can streaming fall back mid-stream?**
No. Once the first byte reaches your agent, the stream belongs to one provider. Before that, fallback works, including when a provider hides an error in a 200 response.

**Can I limit what an agent may use?**
Yes. Give each agent its own client key with a per-minute limit and allowed model patterns. See [Client keys](clients.md).

## Contributing

**How do I add a provider?**
Add one entry to `src/providers/presets.js`, regenerate the providers page, and add nothing else; tests check the rest. See [Contributing](../CONTRIBUTING.md).

**Where do I report a bug or a security problem?**
Bugs: open an issue. Security problems: follow the [security policy](../SECURITY.md) and do not open a public issue.

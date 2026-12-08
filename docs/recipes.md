# Recipes: make any agent work infinitely

An agent stops working when its one key hits a limit. These recipes make that stop being your problem. Model names below are examples; use the names from your own provider's **Refresh models** list.

## Free first, paid last

Goal: spend nothing until the free tiers are exhausted.

1. Add every free provider you have an account with (Groq, Cerebras, Gemini, GitHub Models, an OpenRouter `:free` model).
2. Add a cheap paid provider last (DeepSeek, Together, or whatever you already pay for).
3. Create a route `free-chat` with targets in that order. Strategy: **Try targets in order**.

Every free tier has limits. When one runs dry its keys cool down and the next target answers, so the agent keeps going.

## Many accounts, one provider

Free tiers are per account. Put each account's key into the same provider:

```text
Providers > Groq > Add keys
gsk_account_one
gsk_account_two
gsk_account_three
```

UAKS rotates between them. When one is rate limited it is skipped until its cooldown ends. Check each provider's terms for how many accounts are acceptable.

## The same open model on three hosts

Strategy: **Spread requests across targets**. Route `llama` with the same model on Groq, Cerebras and Together. Three hosts means three independent sets of limits, and load is shared instead of burning one host first.

## Coding agent

Create a route `coder`. Put your best coding model first, then two alternatives from different providers. Give the agent only the client key and the model name `coder`.

## Agents that hard-code a model name

Many tools insist on `gpt-4o` or `claude-3`. Do not fight them:

1. **Settings**, then **Route for unknown model names**.
2. Choose a route such as `auto`.

Any model name UAKS does not know is answered by that route.

## One client key per agent

**Clients**, then **New client key**, once per agent:

- name it after the agent so the request log is readable,
- set a per-minute limit for anything you share with other people,
- restrict models with a pattern such as `groq/*` if an agent should only use some providers.

Leaked or retired? **Turn off** or **Remove** that one key. Nothing else changes.

## Keep it up when your laptop sleeps

Run UAKS on an always-on machine (a small VPS, or a Kaggle/Colab session) with [Firebase sync](firebase.md) and a [Cloudflare tunnel](cloudflare-tunnel.md). Your agents use the public address; your laptop is just another place to edit keys.

## Chain models without setup

No route needed for a quick experiment:

```text
model = groq/llama-3.3-70b-versatile,xai/grok-4.1-fast,gemini/gemini-2.5-flash
```

A comma list is tried in order, exactly like a route.

## Local model as the last resort

Add **Ollama** (no key) as the final target of a route. When every cloud provider is limited, the local model still answers.

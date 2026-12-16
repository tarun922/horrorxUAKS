# Connect any CLI or agent

Use a UAKS client key (`KEY` below).

| Tool speaks | Endpoint |
| --- | --- |
| OpenAI Chat Completions | `http://127.0.0.1:8787/v1` |
| OpenAI Responses | `http://127.0.0.1:8787/v1/responses` |
| Anthropic Messages | `http://127.0.0.1:8787` |

## Claude Code

```bash
export ANTHROPIC_BASE_URL=http://127.0.0.1:8787
export ANTHROPIC_AUTH_TOKEN=KEY
export ANTHROPIC_MODEL=uaks/auto
claude
```

## Codex CLI (`~/.codex/config.toml`)

```toml
model = "uaks/auto"
model_provider = "uaks"

[model_providers.uaks]
name = "UAKS"
base_url = "http://127.0.0.1:8787/v1"
env_key = "UAKS_KEY"
wire_api = "responses"
```

## Other OpenAI-compatible tools

```bash
export OPENAI_BASE_URL=http://127.0.0.1:8787/v1
export OPENAI_API_KEY=KEY
```

## Gemini CLI

```bash
export GOOGLE_GEMINI_BASE_URL=http://127.0.0.1:8787
export GEMINI_API_KEY=KEY
gemini -m uaks/auto
```

Choose API key sign-in in Gemini CLI; Google account login ignores the base URL. Plain HTTP works only for localhost. In sandbox mode the variable may not reach the CLI, so turn the sandbox off.

## Any format, any provider

Every route works from all four formats. Providers on `api.anthropic.com` (or a base URL ending in `/anthropic`) are called with the native Messages API, and everything else with Chat Completions.

## Limits

Web search runs only when the answering provider is OpenRouter or Anthropic, and they may charge for it. Sources reach Responses and Chat clients as citations, Gemini clients as grounding chunks, and Claude Code as a list under the answer. Custom (free-form) Codex tool calls are sent once complete.

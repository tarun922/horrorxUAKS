# Connect your editor or agent

Run `node bin/uaks.js setup <tool>` for the exact text to paste. Add `--key YOUR_KEY`; `--write` also writes Codex's file (with a backup).

| Tool | How it connects | Notes |
| --- | --- | --- |
| Claude Code, Codex CLI, Gemini CLI | Anthropic, Responses and Gemini formats | Verified against the real CLIs with a fake provider. |
| VS Code Copilot Chat | Custom Endpoint (Chat Completions, Responses or Messages) | Copilot's own ghost text cannot use a custom endpoint: use the UAKS Inline extension below. |
| Zed | OpenAI-compatible provider; edit predictions via `uaks/raw` | Add completion models under `uaks/raw` at `/ui/auto`. |
| ZCode | Custom provider, Chat completions | Set in the app: Settings, Model settings. |
| Cursor | Override OpenAI Base URL | Needs a public HTTPS address: `uaks start --tunnel`. Cursor Tab cannot be redirected; the extension below may add ghost text beside it (untested). |
| Continue | OpenAI provider, `uaks/inline` for autocomplete | |
| Antigravity | Community bridge extension for chat; UAKS Inline extension for ghost text | Antigravity has no official custom-provider setting. |
| Tools with an Ollama provider | Host set to UAKS | `/api/tags`, `/api/chat`, `/api/generate`. |
| Azure-style clients | `/openai/deployments/<model>/chat/completions`, key in `api-key` | |
| Any MCP client | `node bin/uaks.js mcp` | UAKS web search and skills as tools. |

`/v1/models` lists context size and capabilities. Context size is the provider's own figure when its model list gives one (refresh the list on the dashboard). Otherwise, and for `uaks/*` routes, it is a generic default of 128k; the real limits depend on the model behind a route.

The request log shows which app called, detected from its User-Agent.

Changing MCP servers (plugins) is only possible from the computer that runs UAKS: requests through a tunnel, a proxy or another address are refused, because adding a server runs a command.

## UAKS Inline extension (VS Code and forks)

`vscode-extension/` is a small extension that shows ghost-text suggestions from `uaks/inline`. It sends the code around your cursor to your own UAKS gateway, and never files named like `.env`, `*.pem`, `*.key` or `credentials*`.

1. Build it: `cd vscode-extension && npx @vscode/vsce package --allow-missing-repository`.
2. In the editor: **Extensions: Install from VSIX...** and pick the file.
3. Run **UAKS: Set API key** and paste a UAKS client key. Set `uaks.baseUrl` if UAKS is not on `127.0.0.1:8787`.
4. Turn Copilot's own inline suggestions off, or the two will compete.

It uses the standard VS Code inline completion API, so it should load in editors built on VS Code. That has only been tested with a stand-in for the API, not inside a real editor.

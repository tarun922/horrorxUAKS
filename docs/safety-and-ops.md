# Safety, limits and running UAKS

## Safety page (`/ui/safety`)

- **Approval.** By default a call to an MCP tool waits for your click (Approve or Deny). No answer within 60 seconds means no. You can ask for every tool, or for nothing.
- **Tools per key.** Limit a client key to some tools, for example only `calculate`.
- **Daily limits per key.** Requests and tokens per day, counted from midnight UTC. A council or race counts every model call. Counters are kept in memory and reset when UAKS restarts, and tokens are counted only when the provider reports them.

## Smarter routing and testing

- **Test my models** (`/ui/auto`) asks each model three short questions (arithmetic, a code snippet, strict JSON) and suggests categories, fast inline models and a judge. It sends about three requests per model, up to 12 models. Nothing is saved until you press Save.
- **Smart routing** tries the fastest and most reliable models first, based on recent requests. It starts empty after a restart.
- **Tool call repair.** Almost-valid tool arguments from weak models (trailing commas, a missing brace, code fences) are repaired before they reach your tool.
- **`uaks/embed`** sends `/v1/embeddings` to the models you pick, for code indexing.

## Running it

- **Docker:** `docker compose up -d`. The port is published on this computer only. Inside a container, plugin changes from the page are refused (the request does not come from the computer itself); edit `mcp.json` in the data volume instead.
- **Start at login (Linux):** `node bin/uaks.js service --write`, then the two `systemctl --user` commands it prints.

## Good to know

- With MCP servers installed, a chat app that uses `uaks/auto` can trigger an approval request. If nobody is watching the Safety page, that call waits 60 seconds and is then refused. Set approval to "Nothing" for tools you fully trust, or switch tools off on `uaks/auto` under Plugins.
- A slow or broken MCP server delays only the first request (up to 3 seconds); after that it is skipped until it is ready.

## Route behaviour worth knowing

- **Billing.** A request that makes several model calls (agent loop, council, `uaks/multi` with proposals and review) counts the tokens of all of them against a key's daily limit, as far as providers report tokens. A live stream's own tokens arrive only at its end and are counted from the earlier calls only.
- **`uaks/embed`.** The first model in the list decides the vector size. A later model is used only when it returns the same size, so an index never mixes sizes. If the first model has not answered since UAKS started, later ones are not used.
- **`uaks/auto` and tools.** Tools are not added to requests that use `response_format`, `functions`, `tool_choice` or `n` above 1. A model that refuses tools is asked in text from then on (for an hour).
- **Switching `uaks/auto` off** closes that name; `uaks/agent` and `uaks/multi` keep working.

# uaks/agent: tools, skills and MCP

Set your app's model to `uaks/agent`. The model can call tools that UAKS runs: DuckDuckGo search, page reading, a calculator, the clock, skills and your MCP servers. It picks models with your `uaks/auto` settings.

If the request already carries tools (Claude Code, Codex, Gemini CLI), UAKS passes them through and the CLI runs them as usual.

Open `http://127.0.0.1:8787/ui/plugins` to add MCP servers and skills without editing files or restarting.

## Skills

```bash
node scripts/add-skills.mjs                      # sickn33/agentic-awesome-skills
node scripts/add-skills.mjs anthropics/skills pdf
```

Only `SKILL.md` text is copied; skill scripts are not run.

## MCP servers

Create `mcp.json` in the UAKS data folder, then restart:

```json
{ "mcpServers": { "files": { "command": "npx", "args": ["-y", "@modelcontextprotocol/server-filesystem", "/home/me/project"] } } }
```

Only stdio servers are supported.

**Warning:** anyone holding a client key that may use `uaks/agent` can make your MCP tools run. Do not share such keys, especially with the tunnel on.

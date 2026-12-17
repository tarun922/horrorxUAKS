import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { mcpTools } from "../src/tools/mcp.js";

test("MCP tools are listed and can be called", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mcp-"));
  const server = path.join(dir, "s.mjs");
  fs.writeFileSync(server, `import readline from "node:readline";
readline.createInterface({ input: process.stdin }).on("line", (l) => {
  const m = JSON.parse(l);
  if (!m.id) return;
  const result = m.method === "tools/list" ? { tools: [{ name: "echo", inputSchema: { type: "object" } }] } : m.method === "tools/call" ? { content: [{ type: "text", text: m.params.arguments.t }] } : {};
  console.log(JSON.stringify({ jsonrpc: "2.0", id: m.id, result }));
}).on("close", () => process.exit());`);
  fs.writeFileSync(path.join(dir, "mcp.json"), JSON.stringify({ mcpServers: { demo: { command: process.execPath, args: [server] } } }));
  const [tool] = await mcpTools(dir);
  assert.equal(tool.name, "demo__echo");
  assert.equal((await tool.run({ t: "hi" }))[0].text, "hi");
});

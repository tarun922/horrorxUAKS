/** `uaks mcp`: UAKS's tools and skills as an MCP server over stdio, for any MCP client */
import readline from "node:readline";
import { allTools } from "./index.js";

export async function serveMcp(dataDir) {
  const app = { config: { dataDir }, settings: {} };
  const tools = await allTools(app);
  const send = (o) => process.stdout.write(JSON.stringify({ jsonrpc: "2.0", ...o }) + "\n");
  const ok = (id, result) => send({ id, result });
  readline.createInterface({ input: process.stdin }).on("line", async (l) => {
    let m;
    try {
      m = JSON.parse(l);
    } catch {
      return;
    }
    if (m.id === undefined) return; // notifications need no answer
    if (m.method === "initialize") return ok(m.id, { protocolVersion: m.params?.protocolVersion || "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "horrorxUAKS", version: "1" } });
    if (m.method === "ping") return ok(m.id, {});
    if (m.method === "tools/list") return ok(m.id, { tools: tools.map((t) => ({ name: t.name, description: t.description, inputSchema: t.parameters })) });
    if (m.method === "tools/call") {
      const t = tools.find((x) => x.name === m.params?.name);
      if (!t) return send({ id: m.id, error: { code: -32602, message: "Unknown tool" } });
      try {
        const r = await t.run(m.params.arguments || {});
        return ok(m.id, { content: [{ type: "text", text: typeof r === "string" ? r : JSON.stringify(r) }] });
      } catch (e) {
        return ok(m.id, { isError: true, content: [{ type: "text", text: e.message }] });
      }
    }
    send({ id: m.id, error: { code: -32601, message: "Method not found" } });
  });
}

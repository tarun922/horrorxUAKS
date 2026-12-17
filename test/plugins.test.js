import test from "node:test";
import assert from "node:assert/strict";
import { startGateway } from "../testkit/helpers.js";

test("plugins API: add and remove an MCP server, blocked through the tunnel", async () => {
  const gw = await startGateway();
  const headers = { authorization: `Bearer ${gw.app.config.adminToken}`, "content-type": "application/json" };
  const call = (method, p, body, extra) => fetch(`${gw.base}/admin/api${p}`, { method, headers: { ...headers, ...extra }, body: body && JSON.stringify(body) });
  try {
    const cfg = { mcpServers: { demo: { command: "no-such-command", env: { TOKEN: "secret-value" } } } };
    assert.equal((await call("POST", "/plugins/mcp", cfg, { "cf-ray": "1" })).status, 403);
    assert.equal((await call("POST", "/plugins/mcp", cfg)).status, 200);
    const list = await (await call("GET", "/plugins")).text();
    assert.match(list, /demo/);
    assert.doesNotMatch(list, /secret-value/);
    assert.equal((await call("DELETE", "/plugins/mcp/demo")).status, 200);
  } finally {
    await gw.close();
  }
});

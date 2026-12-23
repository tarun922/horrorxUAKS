import test from "node:test";
import assert from "node:assert/strict";
import { startGateway, mockUpstream, json, chatOk } from "../testkit/helpers.js";

const deep = (n) => { let o = "x"; for (let i = 0; i < n; i++) o = { a: o }; return o; };
const JUNK = [null, [], "text", 5, true, {}, { model: 5 }, { model: "p1/m", messages: "x" }, { model: "p1/m", messages: [null] }, { model: "p1/m", messages: [{ role: 5, content: {} }] },
  { model: "p1/m", messages: [{ role: "user", content: "hi" }], tools: "x" }, { model: "p1/m", messages: [{ role: "user", content: "hi" }], tools: [null, 5, {}] },
  { model: "p1/m", messages: [{ role: "user", content: "hi" }], tool_choice: 7, stream: "yes", max_tokens: -5, temperature: "hot" },
  { model: "p1/m", contents: "x", input: [null, 5], prompt: [1, 2], suffix: 9, options: null, system: 5, tools: [{ function: 5 }] },
  { model: "p1/m", messages: [{ role: "assistant", tool_calls: [{ function: null }] }, { role: "tool" }] },
  { model: "uaks/inline", prompt: ["a", "b"], max_tokens: -1 }, { model: "uaks/inline", messages: [{ role: "user", content: [null, { text: 5 }] }] },
  { model: "uaks/raw", prompt: deep(50) }, { model: "uaks/agent", messages: [{ role: "user", content: ["x"] }] }, { model: "uaks/multi", messages: [{ role: "user", content: null }] },
  { model: "p1/m", messages: [{ role: "user", content: "é".repeat(200000) }] }];
const PATHS = ["/v1/chat/completions", "/v1/completions", "/v1/embeddings", "/v1/messages", "/v1/responses", "/v1beta/models/p1%2Fm:generateContent", "/v1beta/models/p1%2Fm:streamGenerateContent",
  "/api/chat", "/api/generate", "/api/show", "/openai/deployments/p1%2Fm/chat/completions", "/openai/deployments/%E0%A4%A/chat/completions", "/v1/messages/count_tokens"];

test("hammering every client endpoint with junk never gives a 5xx or kills the server", async () => {
  const gw = await startGateway();
  const up = await mockUpstream((req, res) => json(res, 200, req.url.includes("embeddings") ? { data: [{ embedding: [1] }] } : chatOk("ok")));
  await gw.app.addProvider({ id: "p1", name: "P1", baseUrl: up.url });
  await gw.app.addKeys("p1", ["sk-upstream-aaaaaaaa"]);
  await gw.app.updateSettings({ auto: { categories: [{ name: "general", keywords: [], targets: ["p1/m"] }], inline: { models: ["p1/m"], rawModels: ["p1/m"], embedModels: ["p1/m"], race: 1 }, multi: { models: ["p1/m"] } } });
  const bad = [];
  try {
    for (const path of PATHS) for (const [i, body] of JUNK.entries()) {
      const r = await fetch(gw.base + path, { method: "POST", headers: { authorization: `Bearer ${gw.key}`, "content-type": "application/json" }, body: typeof body === "string" && i % 2 ? body : JSON.stringify(body) });
      if (r.status >= 500) bad.push(`${path} #${i} -> ${r.status} ${(await r.text()).slice(0, 80)}`);
      else await r.arrayBuffer();
    }
    // admin endpoints, with the admin token
    const admin = { authorization: "Bearer admin-secret", "content-type": "application/json" };
    for (const [m, p] of [["POST", "/auto/tune"], ["POST", "/auto/preview"], ["POST", "/approvals/x"], ["POST", "/plugins/mcp"], ["POST", "/plugins/search"], ["POST", "/plugins/skills"], ["PUT", "/settings"], ["DELETE", "/plugins/skills/..%2F..%2Fetc"]])
      for (const [i, body] of JUNK.slice(0, 14).entries()) {
        const r = await fetch(`${gw.base}/admin/api${p}`, { method: m, headers: admin, body: m === "DELETE" ? undefined : JSON.stringify(i === 5 ? { safety: JUNK[i], tools: JUNK[i + 1], auto: JUNK[i] } : body) });
        if (r.status >= 500) bad.push(`ADMIN ${m} ${p} #${i} -> ${r.status} ${(await r.text()).slice(0, 80)}`);
        else await r.arrayBuffer();
      }
    assert.equal((await fetch(`${gw.base}/v1/models`, { headers: { authorization: `Bearer ${gw.key}` } })).status, 200); // still alive
    assert.deepEqual(bad, []);
  } finally {
    await gw.close();
    await up.close();
  }
});

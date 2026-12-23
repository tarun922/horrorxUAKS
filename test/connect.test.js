import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { startGateway, mockUpstream, json, chatOk } from "../testkit/helpers.js";
import { sanitize } from "../src/core/sanitize.js";

test("sanitize: odd tool schemas and roles are made strict-safe", () => {
  const o = sanitize({ messages: [{ role: "developer", content: "x" }], tool_choice: "auto", tools: [{ type: "function", function: { name: "a", strict: true, parameters: { $schema: "x", type: "object" } } }, { type: "function", function: { name: "a" } }, { type: "web_search" }] });
  assert.equal(o.messages[0].role, "system");
  assert.equal(o.tools.length, 1);
  assert.deepEqual(o.tools[0].function.parameters, { type: "object", properties: {} });
  assert.equal(sanitize({ tool_choice: "auto", tools: [] }).tool_choice, undefined);
});

test("Azure routes, Ollama API, uaks/raw and richer /v1/models", async () => {
  const gw = await startGateway();
  const seen = [];
  const up = await mockUpstream((req, res, body) => {
    seen.push({ url: req.url, model: body.model, prompt: body.prompt });
    json(res, 200, req.url.includes("completions") && !req.url.includes("chat") ? { choices: [{ text: "RAW" }] } : chatOk("hello"));
  });
  await gw.app.addProvider({ id: "p1", name: "P1", baseUrl: up.url });
  await gw.app.addKeys("p1", ["sk-upstream-aaaaaaaa"]);
  try {
    // Azure style: the deployment is the model, the key arrives as api-key
    let r = await gw.call("/openai/deployments/p1%2Fm/chat/completions?api-version=2024-10-21", { messages: [{ role: "user", content: "hi" }] });
    assert.equal(r.status, 200);
    assert.equal(seen.at(-1).model, "m");
    // the key may also come as api-key
    r = await fetch(`${gw.base}/openai/deployments/p1%2Fm/chat/completions`, { method: "POST", headers: { "api-key": gw.key, "content-type": "application/json" }, body: JSON.stringify({ messages: [{ role: "user", content: "hi" }] }) });
    assert.equal(r.status, 200);
    // Ollama-style chat, not streamed
    r = await gw.call("/api/chat", { model: "p1/m", stream: false, messages: [{ role: "user", content: "hi" }] });
    assert.equal((await r.json()).message.content, "hello");
    // Ollama-style streaming ends with done:true
    r = await gw.call("/api/generate", { model: "p1/m", prompt: "hi" });
    const lines = (await r.text()).trim().split("\n").map(JSON.parse);
    assert.equal(lines.at(-1).done, true);
    // raw completions pass the prompt through untouched
    await gw.app.updateSettings({ auto: { inline: { rawModels: ["p1/zeta"] } } });
    r = await gw.call("/v1/completions", { model: "uaks/raw", prompt: "<|special|>edit" });
    assert.equal((await r.json()).choices[0].text, "RAW");
    assert.equal(seen.at(-1).prompt, "<|special|>edit");
    // model list carries context sizes
    const list = await (await fetch(`${gw.base}/v1/models`, { headers: { authorization: `Bearer ${gw.key}` } })).json();
    assert.ok(list.data.every((m) => m.context_length > 0));
    assert.ok(list.data.some((m) => m.id === "uaks/raw"));
  } finally {
    await gw.close();
    await up.close();
  }
});

test("uaks mcp serves tools over stdio", async () => {
  const p = spawn(process.execPath, ["bin/uaks.js", "mcp"], { stdio: ["pipe", "pipe", "ignore"], env: { ...process.env, UAKS_DATA_DIR: "/tmp/uaks-mcp-test" } });
  let out = "";
  p.stdout.on("data", (d) => (out += d));
  p.stdin.write('{"jsonrpc":"2.0","id":1,"method":"initialize","params":{}}\n{"jsonrpc":"2.0","id":2,"method":"tools/list"}\n{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"calculate","arguments":{"expression":"6*7"}}}\n');
  for (let i = 0; i < 50 && !out.includes('"id":3'); i++) await new Promise((ok) => setTimeout(ok, 100));
  p.kill();
  assert.match(out, /web_search/);
  assert.match(out, /"text":"42"/);
});

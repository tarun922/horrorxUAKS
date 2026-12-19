import test from "node:test";
import assert from "node:assert/strict";
import { startGateway, mockUpstream, json, chatOk } from "../testkit/helpers.js";
import { calculate } from "../src/tools/calc.js";
import { assertPublic, parseDuck } from "../src/tools/web.js";

test("tools: calculator, private address block, result parsing", async () => {
  assert.equal(calculate("2*(3+4)"), "14");
  assert.throws(() => calculate("process.exit()"));
  for (const u of ["http://127.0.0.1/", "http://[::1]/", "http://[::ffff:127.0.0.1]/", "http://192.168.1.1/", "file:///etc/passwd"]) await assert.rejects(assertPublic(u), u);
  assert.equal(parseDuck('<a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.com">Ex</a>')[0].url, "https://example.com");
});

test("uaks/agent runs a tool and returns the answer", async () => {
  const gw = await startGateway();
  let seen = "";
  const up = await mockUpstream((req, res, body) => {
    const done = body.messages.find((m) => m.role === "tool");
    if (done) {
      seen = done.content;
      return json(res, 200, chatOk("it is 14"));
    }
    json(res, 200, { choices: [{ message: { role: "assistant", content: null, tool_calls: [{ id: "c1", type: "function", function: { name: "calculate", arguments: '{"expression":"2*7"}' } }] }, finish_reason: "tool_calls" }] });
  });
  await gw.app.addProvider({ id: "p1", name: "P1", baseUrl: up.url });
  await gw.app.addKeys("p1", ["sk-upstream-aaaaaaaa"]);
  await gw.app.updateSettings({ auto: { categories: [{ name: "general", keywords: [], targets: ["p1/m"] }] } });
  try {
    const r = await gw.call("/v1/chat/completions", { model: "uaks/agent", messages: [{ role: "user", content: "2*7?" }] });
    assert.equal((await r.json()).choices[0].message.content, "it is 14");
    assert.equal(seen, "14");
  } finally {
    await gw.close();
    await up.close();
  }
});

test("uaks/auto runs tools for apps that send none, unless switched off", async () => {
  const gw = await startGateway();
  let toolsSeen = 0;
  const up = await mockUpstream((req, res, body) => {
    if (body.tools?.length) toolsSeen++;
    if (body.messages.some((m) => m.role === "tool")) return json(res, 200, chatOk("it is 14"));
    if (!body.tools) return json(res, 200, chatOk("plain"));
    json(res, 200, { choices: [{ message: { role: "assistant", content: null, tool_calls: [{ id: "c1", type: "function", function: { name: "calculate", arguments: '{"expression":"2*7"}' } }] }, finish_reason: "tool_calls" }] });
  });
  await gw.app.addProvider({ id: "p1", name: "P1", baseUrl: up.url });
  await gw.app.addKeys("p1", ["sk-upstream-aaaaaaaa"]);
  await gw.app.updateSettings({ auto: { categories: [{ name: "general", keywords: [], targets: ["p1/m"] }] } });
  const ask = async () => (await (await gw.call("/v1/chat/completions", { model: "uaks/auto", messages: [{ role: "user", content: "2*7?" }] })).json()).choices[0].message.content;
  try {
    assert.equal(await ask(), "it is 14");
    await gw.app.updateSettings({ tools: { inject: false } });
    assert.equal(await ask(), "plain");
  } finally {
    await gw.close();
    await up.close();
  }
});

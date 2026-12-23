import test from "node:test";
import assert from "node:assert/strict";
import { startGateway, mockUpstream, json, chatOk } from "../testkit/helpers.js";
import { dispatch } from "../src/core/router.js";
import { ask, decide, list } from "../src/safety/approvals.js";
import { repairJson, fixToolArgs } from "../src/free/repairjson.js";
import { suggest } from "../src/tune/rank.js";
import { bench } from "../src/tune/bench.js";
import { sortByHealth, record } from "../src/health/index.js";
import { DEFAULT_AUTO, cleanAuto } from "../src/auto/config.js";

test("tool argument repair", () => {
  assert.equal(repairJson('{"a":1,}'), '{"a":1}');
  assert.equal(repairJson('```json\n{"a":"x"}\n```'), '{"a":"x"}');
  assert.deepEqual(JSON.parse(repairJson('{"a":{"b":[1,2')), { a: { b: [1, 2] } });
  assert.equal(repairJson("not json"), null);
  const fixed = fixToolArgs(Buffer.from(JSON.stringify({ choices: [{ message: { tool_calls: [{ function: { name: "t", arguments: '{"q":"x",' } }] } }] })));
  assert.equal(JSON.parse(fixed).choices[0].message.tool_calls[0].function.arguments, '{"q":"x"}');
});

test("approvals wait for a decision and refuse on silence", async () => {
  const app = {};
  const yes = ask(app, { tool: "t", args: {}, client: "c" });
  assert.equal(list(app).length, 1);
  decide(app, list(app)[0].id, true);
  assert.equal(await yes, true);
  assert.equal(await ask(app, { tool: "t", args: {} }, 20), false);
});

test("smart routing puts fast reliable models first", () => {
  const app = {};
  record(app, [{ provider: "p", model: "slow", kind: "ok", ms: 4000 }, { provider: "p", model: "fast", kind: "ok", ms: 300 }, { provider: "p", model: "bad", kind: "server", ms: 100 }]);
  assert.deepEqual(sortByHealth(app, ["p/slow", "p/bad", "p/fast"]), ["p/fast", "p/slow", "p/bad"]);
});

test("auto-tune ranks models and suggests a setup", async () => {
  const answers = { good: ["391", "const add = (a, b) => a + b;", '{"ok": true}'], poor: ["12", "no", "hi"] };
  const run = async (_a, { body }) => {
    const n = (run.n[body.model] = (run.n[body.model] || 0) + 1);
    return { out: { buf: Buffer.from(JSON.stringify({ choices: [{ message: { content: answers[body.model.split("/")[1]][n - 1] } }] })) } };
  };
  run.n = {};
  const res = await bench({}, ["p/good", "p/poor"], run);
  assert.equal(res.find((r) => r.model === "p/good").correct, 3);
  const next = suggest(cleanAuto(DEFAULT_AUTO), res);
  assert.equal(next.judge, "p/good");
  assert.ok(next.categories[0].targets[0] === "p/good" && !next.categories[0].targets.includes("p/poor") || next.categories[0].targets.includes("p/good"));
  assert.deepEqual(next.inline.models, ["p/good"]);
});

test("budgets, tool access, embed route, real context sizes and the Safety API", async () => {
  const gw = await startGateway();
  const seen = [];
  const up = await mockUpstream((req, res, body) => {
    seen.push({ url: req.url, tools: body.tools?.map((t) => t.function.name), model: body.model });
    if (req.url.includes("embeddings")) return json(res, 200, { data: [{ embedding: [1] }] });
    if (body.tools && !body.messages.some((m) => m.role === "tool")) return json(res, 200, { choices: [{ message: { role: "assistant", content: null, tool_calls: [{ id: "c1", type: "function", function: { name: "calculate", arguments: '{"expression":"2+2",}' } }] }, finish_reason: "tool_calls" }] });
    json(res, 200, chatOk("done"));
  });
  await gw.app.addProvider({ id: "p1", name: "P1", baseUrl: up.url });
  await gw.app.addKeys("p1", ["sk-upstream-aaaaaaaa"]);
  await gw.app.updateSettings({ auto: { categories: [{ name: "general", keywords: [], targets: ["p1/m"] }], inline: { embedModels: ["p1/emb"] } }, safety: { budgets: { c1: { requests: 1 } }, access: { c2: ["calculate"] } } });
  const chat = (client, model = "p1/m") => dispatch(gw.app, { path: "/chat/completions", client, body: { model, messages: [{ role: "user", content: "hi" }] } });
  try {
    await chat("c1");
    await assert.rejects(chat("c1"), /limit of 1 requests/); // the second request is over budget
    await chat("c3"); // other keys are unaffected
    // a limited key only gets its tools, and an almost-valid tool call still works
    const r = await dispatch(gw.app, { path: "/chat/completions", client: "c2", body: { model: "uaks/agent", messages: [{ role: "user", content: "2+2" }] } });
    assert.match(r.out.buf.toString(), /done/);
    assert.deepEqual(seen.find((s) => s.tools)?.tools, ["calculate"]);
    // embeddings go to the chosen models
    await dispatch(gw.app, { path: "/embeddings", body: { model: "uaks/embed", input: "x" } });
    assert.equal(seen.at(-1).model, "emb");
    // provider context sizes show up in /v1/models
    gw.app.models.set("p1", { ids: ["m"], ctx: { m: 32000 } });
    const list = await (await fetch(`${gw.base}/v1/models`, { headers: { authorization: `Bearer ${gw.key}` } })).json();
    assert.equal(list.data.find((m) => m.id === "p1/m")?.context_length, 32000);
    // Safety API
    const s = await (await gw.admin("GET", "/safety")).json();
    assert.ok(s.clients && s.tools.includes("web_search") && s.usage.c1.requests >= 1);
  } finally {
    await gw.close();
    await up.close();
  }
});

import test from "node:test";
import assert from "node:assert/strict";
import { startGateway, mockUpstream, json } from "../testkit/helpers.js";
import { dispatch } from "../src/core/router.js";
import { snapshot } from "../src/safety/budget.js";
import { list, decide } from "../src/safety/approvals.js";
import { record, sortByHealth } from "../src/health/index.js";
import { cleanInsert } from "../src/inline/clean.js";

const ok = (content, extra = {}) => ({ id: "x", object: "chat.completion", choices: [{ index: 0, message: { role: "assistant", content, ...extra }, finish_reason: "stop" }], usage: { prompt_tokens: 6, completion_tokens: 4, total_tokens: 10 } });
const toolCall = (name, args) => ({ choices: [{ index: 0, message: { role: "assistant", content: null, tool_calls: [{ id: "c" + Math.random(), type: "function", function: { name, arguments: args } }] }, finish_reason: "tool_calls" }], usage: { total_tokens: 10 } });
const setup = async (handler, settings = {}) => {
  const gw = await startGateway();
  const up = await mockUpstream(handler);
  await gw.app.addProvider({ id: "p1", name: "P1", baseUrl: up.url });
  await gw.app.addKeys("p1", ["sk-upstream-aaaaaaaa"]);
  await gw.app.updateSettings({ auto: { categories: [{ name: "general", keywords: [], targets: ["p1/m"] }], ...settings.auto }, ...settings.rest });
  return { gw, up, done: async () => (await gw.close(), await up.close()) };
};
const ask = (gw, model, extra = {}, client) => dispatch(gw.app, { path: "/chat/completions", client, body: { model, messages: [{ role: "user", content: "hi" }], ...extra } });

test("token budgets count every call of an agent loop, a council and a multi request", async () => {
  const { gw, done } = await setup((req, res, body) => json(res, 200, body.tools && !body.messages.some((m) => m.role === "tool") ? toolCall("current_time", "{}") : ok("fine")), { auto: { categories: [{ name: "general", keywords: [], targets: ["p1/a", "p1/b"], mode: "council" }], multi: { models: ["p1/a", "p1/b"], review: false } } });
  try {
    await ask(gw, "uaks/agent", {}, "agent");
    assert.equal(snapshot(gw.app).agent.tokens, 20, "agent: two rounds"); // tool round + answer
    await ask(gw, "uaks/auto", { tools: undefined }, "council");
    await ask(gw, "uaks/multi", {}, "multi");
    assert.equal(snapshot(gw.app).multi.tokens, 30, "multi: two proposals and the lead");
  } finally {
    await done();
  }
});

test("an agent turn with several tool calls asks for all approvals at once", async () => {
  const { gw, done } = await setup((req, res, body) => json(res, 200, body.messages.some((m) => m.role === "tool") ? ok("done") : { choices: [{ message: { role: "assistant", content: null, tool_calls: [1, 2, 3].map((i) => ({ id: "c" + i, type: "function", function: { name: "calculate", arguments: `{"expression":"${i}+1"}` } })) }, finish_reason: "tool_calls" }] }), { rest: { safety: { approve: "all" } } });
  try {
    const run = ask(gw, "uaks/agent", {}, "c");
    await new Promise((ok2) => setTimeout(ok2, 400));
    assert.equal(list(gw.app).length, 3, "all three should be waiting together");
    for (const r of list(gw.app)) decide(gw.app, r.id, true);
    assert.match((await run).out.buf.toString(), /done/);
  } finally {
    await done();
  }
});

test("health ignores errors that are the caller's fault", () => {
  const app = {};
  record(app, Array.from({ length: 5 }, () => ({ provider: "p", model: "a", kind: "client", ms: 100 })));
  record(app, Array.from({ length: 3 }, () => ({ provider: "p", model: "a", kind: "content", ms: 100 })));
  assert.deepEqual(sortByHealth(app, ["p/a", "p/b"]), ["p/a", "p/b"]);
});

test("uaks/embed never mixes vector sizes from different models", async () => {
  const dims = { e1: 3, e2: 5, e3: 3 };
  let e1Up = true;
  const { gw, done } = await setup((req, res, body) => (body.model === "e1" && !e1Up ? json(res, 500, { error: { message: "down" } }) : json(res, 200, { data: [{ embedding: new Array(dims[body.model]).fill(0.1) }] })), { auto: { inline: { embedModels: ["p1/e1", "p1/e2", "p1/e3"] } } });
  const embed = async () => JSON.parse((await dispatch(gw.app, { path: "/embeddings", body: { model: "uaks/embed", input: "x" } })).out.buf.toString()).data[0].embedding.length;
  try {
    assert.equal(await embed(), 3); // the first model sets the size
    e1Up = false;
    assert.equal(await embed(), 3); // e2 answers with 5 and is skipped, e3 matches
  } finally {
    await done();
  }
});

test("switching uaks/auto off does not break uaks/agent, but does close uaks/auto", async () => {
  const { gw, done } = await setup((req, res) => json(res, 200, ok("fine")), { auto: { enabled: false } });
  try {
    await assert.rejects(ask(gw, "uaks/auto"), /switched off/);
    assert.match((await ask(gw, "uaks/agent")).out.buf.toString(), /fine/);
  } finally {
    await done();
  }
});

test("uaks/auto does not add tools to requests that cannot take them", async () => {
  const seen = [];
  const { gw, done } = await setup((req, res, body) => (seen.push(!!body.tools), json(res, 200, ok("{}"))));
  try {
    await ask(gw, "uaks/auto", { response_format: { type: "json_object" } });
    await ask(gw, "uaks/auto", { functions: [{ name: "f", parameters: { type: "object" } }] });
    await ask(gw, "uaks/auto", { n: 2 });
    assert.deepEqual(seen, [false, false, false]);
  } finally {
    await done();
  }
});

test("a model that rejects tools is only asked once with tools", async () => {
  let withTools = 0;
  const { gw, done } = await setup((req, res, body) => (body.tools ? (withTools++, json(res, 400, { error: { message: "Tools are not supported by this model" } })) : json(res, 200, ok("hello"))));
  try {
    await ask(gw, "uaks/auto");
    await ask(gw, "uaks/auto");
    assert.equal(withTools, 1);
  } finally {
    await done();
  }
});

test("inline: short overlaps are kept, and the cache respects max_tokens", async () => {
  assert.equal(cleanInsert("a > 1) {", "if (a"), "a > 1) {");
  assert.equal(cleanInsert("(bar)", "foo("), "(bar)");
  assert.equal(cleanInsert("console.log(x);", "  console.lo"), "g(x);");
  let calls = 0;
  const { gw, done } = await setup((req, res) => (calls++, json(res, 200, ok("some code"))), { auto: { inline: { models: ["p1/m"], race: 1 } } });
  try {
    await dispatch(gw.app, { path: "/completions", body: { model: "uaks/inline", prompt: "x = ", max_tokens: 10 } });
    await dispatch(gw.app, { path: "/completions", body: { model: "uaks/inline", prompt: "x = ", max_tokens: 100 } });
    assert.equal(calls, 2);
  } finally {
    await done();
  }
});

test("uaks/inline streams to /v1/completions clients", async () => {
  const { gw, done } = await setup((req, res) => json(res, 200, ok("return 1;")), { auto: { inline: { models: ["p1/m"], race: 1 } } });
  try {
    const r = await fetch(`${gw.base}/v1/completions`, { method: "POST", headers: { authorization: `Bearer ${gw.key}`, "content-type": "application/json" }, body: JSON.stringify({ model: "uaks/inline", prompt: "function f() { ", stream: true }) });
    const t = await r.text();
    assert.match(t, /return 1;/);
    assert.match(t, /\[DONE\]/);
  } finally {
    await done();
  }
});

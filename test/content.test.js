import test from "node:test";
import assert from "node:assert/strict";
import { startGateway, mockUpstream, json, chatOk } from "../testkit/helpers.js";
import { isContentRejection } from "../src/core/router.js";

const REFUSED = "input rejected by content safety screening";
const reject = (message = REFUSED, status = 400) => (req, res) => json(res, status, { error: { message, type: "invalid_request_error" } });

test("content filter: provider safety refusals are recognised, other errors are not", () => {
  const yes = [
    [400, JSON.stringify({ error: { message: REFUSED } })],
    [400, '{"error":{"code":"1301","message":"系统检测到输入或生成内容可能包含不安全或敏感内容"}}'],
    [400, "Invalid prompt: your prompt was flagged as potentially violating our usage policy."],
    [400, '{"error":{"code":"content_filter","message":"The response was filtered"}}'],
    [403, "Your request was blocked by our moderation system"],
    [422, "content policy violation"],
  ];
  for (const [status, body] of yes) assert.equal(isContentRejection(status, body), true, `${status} ${body}`);
  const no = [
    [400, '{"error":{"message":"messages must not be empty"}}'],
    [403, '{"error":{"message":"You do not have access to this model"}}'],
    [401, REFUSED], // a rejected key is never a content problem
    [429, "moderation rate limit"],
    [500, REFUSED],
    [400, ""],
  ];
  for (const [status, body] of no) assert.equal(isContentRejection(status, body), false, `${status} ${body}`);
});

test("content filter: when every provider refuses the text the client gets a clear 400 that it should not retry", async () => {
  const gw = await startGateway();
  const a = await mockUpstream(reject());
  const b = await mockUpstream(reject("content policy violation"));
  await gw.app.addProvider({ id: "alpha", name: "Alpha", baseUrl: a.url });
  await gw.app.addProvider({ id: "beta", name: "Beta", baseUrl: b.url });
  await gw.app.addKeys("alpha", ["sk-alpha-key-1-aaaa", "sk-alpha-key-2-bbbb"]);
  await gw.app.addKeys("beta", ["sk-beta-key-1-cccc", "sk-beta-key-2-dddd"]);
  await gw.app.putAlias("super", { targets: [{ provider: "alpha", model: "m" }, { provider: "beta", model: "m" }] });
  try {
    const r = await gw.chat("super");
    assert.equal(r.status, 400, "400 tells agents not to retry; the old 502 made them retry a refusal forever");
    const e = (await r.json()).error;
    assert.equal(e.code, "content_rejected");
    assert.equal(e.type, "invalid_request_error");
    assert.match(e.message, /alpha, beta/);
    assert.match(e.message, /input rejected by content safety screening/);
    assert.match(e.message, /same text gets the same answer/);
    assert.deepEqual(e.attempts.map((x) => [x.provider, x.kind]), [["alpha", "content"], ["beta", "content"]]);
    assert.match(e.attempts[1].message, /content policy violation/, "each provider's own reason is shown");
    assert.equal(a.calls.length, 1, "a second key on the same provider would only say the same thing");
    assert.equal(b.calls.length, 1);
  } finally {
    await gw.close();
    await a.close();
    await b.close();
  }
});

test("content filter: a refusal is not held against the key or the provider, and the next provider gets its chance", async () => {
  const gw = await startGateway();
  const strict = await mockUpstream(reject());
  const loose = await mockUpstream((req, res) => json(res, 200, chatOk("answered by the lenient provider")));
  await gw.app.addProvider({ id: "strict", name: "Strict", baseUrl: strict.url });
  await gw.app.addProvider({ id: "loose", name: "Loose", baseUrl: loose.url });
  await gw.app.addKeys("strict", ["sk-strict-key-aaaa"]);
  await gw.app.addKeys("loose", ["sk-loose-key-bbbb"]);
  await gw.app.putAlias("super", { targets: [{ provider: "strict", model: "m" }, { provider: "loose", model: "m" }] });
  try {
    for (let i = 0; i < 3; i++) {
      const r = await gw.chat("super");
      assert.equal(r.status, 200);
      assert.equal(r.headers.get("x-uaks-provider"), "loose");
      assert.equal(r.headers.get("x-uaks-attempts"), "2");
    }
    assert.equal(strict.calls.length, 3, "the strict provider is still asked every time: it is not cooled down or disabled");
    const key = gw.app.publicState().providers.find((p) => p.id === "strict").keys[0];
    assert.equal(key.state, "active");
    assert.equal(key.lastError, null, "no scary 'last error' on a key that works");
    assert.equal(gw.app.pool.breakerOpen("strict"), false);
    // the admin log shows every attempt, including who refused
    const log = (await (await gw.admin("GET", "/stats")).json()).recent[0];
    assert.equal(log.detail.length, 2);
    assert.deepEqual(log.detail.map((d) => [d.provider, d.kind]), [["strict", "content"], ["loose", "ok"]]);
    assert.match(log.detail[0].message, /content safety/);
  } finally {
    await gw.close();
    await strict.close();
    await loose.close();
  }
});

test("content filter: a single refusing provider gets the same clear error", async () => {
  const gw = await startGateway();
  const up = await mockUpstream(reject());
  await gw.app.addProvider({ id: "only", name: "Only", baseUrl: up.url });
  await gw.app.addKeys("only", ["sk-only-key-aaaa"]);
  try {
    const r = await gw.chat("only/m");
    assert.equal(r.status, 400);
    const e = (await r.json()).error;
    assert.equal(e.code, "content_rejected");
    assert.match(e.message, /^The provider only rejected this input on safety grounds/);
  } finally {
    await gw.close();
    await up.close();
  }
});

test("content filter: a refusal mixed with a real outage is still reported as a failure", async () => {
  const gw = await startGateway();
  const strict = await mockUpstream(reject());
  const down = await mockUpstream((req, res) => json(res, 500, { error: { message: "overloaded" } }));
  await gw.app.addProvider({ id: "strict", name: "Strict", baseUrl: strict.url });
  await gw.app.addProvider({ id: "down", name: "Down", baseUrl: down.url });
  await gw.app.addKeys("strict", ["sk-strict-key-aaaa"]);
  await gw.app.addKeys("down", ["sk-down-key-bbbb"]);
  await gw.app.putAlias("mixed", { targets: [{ provider: "strict", model: "m" }, { provider: "down", model: "m" }] });
  try {
    const r = await gw.chat("mixed");
    assert.equal(r.status, 502);
    assert.equal((await r.json()).error.code, "all_upstreams_failed");
  } finally {
    await gw.close();
    await strict.close();
    await down.close();
  }
});

test("errors never hand a provider's message to the client unless it is a content refusal, but the admin log has it", async () => {
  const gw = await startGateway();
  const up = await mockUpstream((req, res) => json(res, 401, { error: { message: "Incorrect API key provided: sk-live-abc***wxyz" } }));
  await gw.app.addProvider({ id: "p1", name: "P1", baseUrl: up.url });
  await gw.app.addKeys("p1", ["sk-live-abcdefghijklmnopwxyz"]);
  try {
    const r = await gw.chat("p1/m");
    const text = await r.text();
    assert.ok(!text.includes("Incorrect API key") && !text.includes("abc***"), "a partial key echoed by a provider must not reach the client");
    const log = (await (await gw.admin("GET", "/stats")).json()).recent[0];
    assert.ok(log.detail[0].message.includes("Incorrect API key"), "the dashboard owner can see why");
  } finally {
    await gw.close();
    await up.close();
  }
});

test("admin Try shows every attempt with the provider's own message", async () => {
  const gw = await startGateway();
  const strict = await mockUpstream(reject());
  const loose = await mockUpstream((req, res) => json(res, 200, chatOk("ok")));
  await gw.app.addProvider({ id: "strict", name: "Strict", baseUrl: strict.url });
  await gw.app.addProvider({ id: "loose", name: "Loose", baseUrl: loose.url });
  await gw.app.addKeys("strict", ["sk-strict-key-aaaa"]);
  await gw.app.addKeys("loose", ["sk-loose-key-bbbb"]);
  await gw.app.putAlias("super", { targets: [{ provider: "strict", model: "m" }, { provider: "loose", model: "m" }] });
  await gw.app.putAlias("refused", { targets: [{ provider: "strict", model: "m" }] });
  try {
    const ok = await (await gw.admin("POST", "/try", { model: "super", prompt: "hi" })).json();
    assert.equal(ok.ok, true);
    assert.equal(ok.attempts[0].kind, "content");
    assert.match(ok.attempts[0].message, /content safety/);
    const bad = await (await gw.admin("POST", "/try", { model: "refused", prompt: "hi" })).json();
    assert.equal(bad.ok, false);
    assert.equal(bad.status, 400);
    assert.match(bad.attempts[0].message, /content safety/);
  } finally {
    await gw.close();
    await strict.close();
    await loose.close();
  }
});

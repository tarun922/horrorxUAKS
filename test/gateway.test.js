import test from "node:test";
import assert from "node:assert/strict";
import { startGateway, mockUpstream, json, chatOk } from "../testkit/helpers.js";

const sse = (res, parts) => {
  res.writeHead(200, { "content-type": "text/event-stream" });
  for (const p of parts) res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: p } }] })}\n\n`);
  res.write(`data: ${JSON.stringify({ choices: [], usage: { prompt_tokens: 4, completion_tokens: 3, total_tokens: 7 } })}\n\n`);
  res.end("data: [DONE]\n\n");
};

test("clients: missing and wrong keys are rejected, x-api-key works", async () => {
  const gw = await startGateway();
  const up = await mockUpstream((req, res) => json(res, 200, chatOk("ok")));
  await gw.app.addProvider({ id: "p1", name: "P1", baseUrl: up.url });
  await gw.app.addKeys("p1", ["sk-upstream-aaaaaaaa"]);
  try {
    let r = await fetch(gw.base + "/v1/chat/completions", { method: "POST", body: "{}" });
    assert.equal(r.status, 401);
    assert.equal((await r.json()).error.code, "missing_api_key");
    r = await fetch(gw.base + "/v1/chat/completions", { method: "POST", headers: { authorization: "Bearer hx-nope" }, body: "{}" });
    assert.equal(r.status, 401);
    r = await gw.call("/v1/chat/completions", { model: "p1/m", messages: [] }, { authorization: "", "x-api-key": gw.key });
    assert.equal(r.status, 200);
  } finally {
    await gw.close();
    await up.close();
  }
});

test("proxy: rewrites model, sends the provider key, never leaks the client key", async () => {
  const gw = await startGateway();
  const up = await mockUpstream((req, res) => json(res, 200, chatOk("hello")));
  await gw.app.addProvider({ id: "p1", name: "P1", baseUrl: up.url + "/v1", headers: { "X-Title": "t" } });
  await gw.app.addKeys("p1", ["sk-upstream-aaaaaaaa"]);
  try {
    const r = await gw.chat("p1/some/model:free", { temperature: 0.2 });
    assert.equal(r.status, 200);
    assert.equal((await r.json()).choices[0].message.content, "hello");
    assert.equal(r.headers.get("x-uaks-provider"), "p1");
    const c = up.calls[0];
    assert.equal(c.url, "/v1/chat/completions");
    assert.equal(c.body.model, "some/model:free");
    assert.equal(c.body.temperature, 0.2);
    assert.equal(c.headers.authorization, "Bearer sk-upstream-aaaaaaaa");
    assert.equal(c.headers["x-title"], "t");
    assert.ok(!JSON.stringify(c.headers).includes(gw.key), "client key must not reach the provider");
  } finally {
    await gw.close();
    await up.close();
  }
});

test("keys: a rate limited key is skipped, then avoided on the next request", async () => {
  const gw = await startGateway();
  const up = await mockUpstream((req, res) =>
    req.headers.authorization.endsWith("AAAAAAAA") ? json(res, 429, { error: { message: "slow down" } }, { "retry-after": "30" }) : json(res, 200, chatOk("from B"))
  );
  await gw.app.addProvider({ id: "p1", name: "P1", baseUrl: up.url });
  await gw.app.addKeys("p1", ["sk-AAAAAAAA", "sk-BBBBBBBB"]);
  try {
    // round robin starts at A first
    const r1 = await gw.chat("p1/m");
    assert.equal(r1.status, 200);
    assert.equal(r1.headers.get("x-uaks-attempts"), "2");
    const aCalls = () => up.calls.filter((c) => c.headers.authorization.endsWith("AAAAAAAA")).length;
    assert.equal(aCalls(), 1);
    for (let i = 0; i < 3; i++) assert.equal((await gw.chat("p1/m")).status, 200);
    assert.equal(aCalls(), 1, "A is cooling down and must not be called again");
    const k = gw.app.publicState().providers[0].keys.find((x) => x.label === "key 1");
    assert.equal(k.state, "cooling");
  } finally {
    await gw.close();
    await up.close();
  }
});

test("keys: a 401 disables the key permanently and the other key answers", async () => {
  const gw = await startGateway();
  const up = await mockUpstream((req, res) =>
    req.headers.authorization.endsWith("AAAAAAAA") ? json(res, 401, { error: { message: "bad key" } }) : json(res, 200, chatOk("ok"))
  );
  await gw.app.addProvider({ id: "p1", name: "P1", baseUrl: up.url });
  await gw.app.addKeys("p1", ["sk-AAAAAAAA", "sk-BBBBBBBB"]);
  try {
    assert.equal((await gw.chat("p1/m")).status, 200);
    await new Promise((r) => setTimeout(r, 50));
    const a = [...gw.app.keysById.values()].find((k) => k.last4 === "AAAA");
    assert.equal(a.enabled, false);
    assert.match(a.disabledReason, /401/);
  } finally {
    await gw.close();
    await up.close();
  }
});

test("routes: fallback goes to the next provider after server errors", async () => {
  const gw = await startGateway();
  const bad = await mockUpstream((req, res) => json(res, 500, { error: { message: "boom" } }));
  const good = await mockUpstream((req, res) => json(res, 200, chatOk("from good")));
  await gw.app.addProvider({ id: "bad", name: "Bad", baseUrl: bad.url });
  await gw.app.addProvider({ id: "good", name: "Good", baseUrl: good.url });
  await gw.app.addKeys("bad", ["sk-bad-1-xxxxx", "sk-bad-2-xxxxx", "sk-bad-3-xxxxx"]);
  await gw.app.addKeys("good", ["sk-good-xxxxx"]);
  await gw.app.putAlias("auto", { targets: [{ provider: "bad", model: "m1" }, { provider: "good", model: "m2" }] });
  try {
    const r = await gw.chat("auto");
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("x-uaks-provider"), "good");
    assert.equal(good.calls[0].body.model, "m2");
    assert.equal(bad.calls.length, 2, "gives up on a failing provider after two server errors");
  } finally {
    await gw.close();
    await bad.close();
    await good.close();
  }
});

test("routes: balance spreads the start, comma lists work as ad-hoc chains", async () => {
  const gw = await startGateway();
  const a = await mockUpstream((req, res) => json(res, 200, chatOk("A")));
  const b = await mockUpstream((req, res) => json(res, 200, chatOk("B")));
  await gw.app.addProvider({ id: "a", name: "A", baseUrl: a.url });
  await gw.app.addProvider({ id: "b", name: "B", baseUrl: b.url });
  await gw.app.addKeys("a", ["sk-aaaaaaaa"]);
  await gw.app.addKeys("b", ["sk-bbbbbbbb"]);
  await gw.app.putAlias("spread", { strategy: "balance", targets: [{ provider: "a", model: "m" }, { provider: "b", model: "m" }] });
  try {
    await gw.chat("spread");
    await gw.chat("spread");
    assert.equal(a.calls.length, 1);
    assert.equal(b.calls.length, 1);
    a.calls.length = 0;
    b.calls.length = 0;
    // first one is unknown to the gateway upstream? both exist: expect a to answer
    const r = await gw.chat("a/x,b/y");
    assert.equal(r.headers.get("x-uaks-provider"), "a");
  } finally {
    await gw.close();
    await a.close();
    await b.close();
  }
});

test("models: unknown names get a helpful 404, the fallback route can answer for them", async () => {
  const gw = await startGateway();
  const up = await mockUpstream((req, res) => json(res, 200, chatOk("ok")));
  await gw.app.addProvider({ id: "p1", name: "P1", baseUrl: up.url, models: ["m-one"] });
  await gw.app.addKeys("p1", ["sk-aaaaaaaa"]);
  await gw.app.putAlias("main", { targets: [{ provider: "p1", model: "m-one" }] });
  try {
    let r = await gw.chat("gpt-4o");
    assert.equal(r.status, 404);
    const e = (await r.json()).error;
    assert.equal(e.code, "model_not_found");
    assert.match(e.message, /main/);
    await gw.app.updateSettings({ fallbackAlias: "main" });
    r = await gw.chat("gpt-4o");
    assert.equal(r.status, 200);
    const list = await (await fetch(gw.base + "/v1/models", { headers: { authorization: `Bearer ${gw.key}` } })).json();
    const ids = list.data.map((m) => m.id);
    assert.ok(ids.includes("main") && ids.includes("p1/m-one"));
  } finally {
    await gw.close();
    await up.close();
  }
});

test("errors: every key limited -> 429 with retry-after; secrets never appear in errors", async () => {
  const gw = await startGateway();
  const up = await mockUpstream((req, res) => json(res, 429, { error: { message: "limit" } }, { "retry-after": "20" }));
  await gw.app.addProvider({ id: "p1", name: "P1", baseUrl: up.url });
  await gw.app.addKeys("p1", ["sk-SECRETAAAA", "sk-SECRETBBBB"]);
  try {
    let r = await gw.chat("p1/m");
    assert.equal(r.status, 429);
    assert.ok(Number(r.headers.get("retry-after")) >= 1);
    const text = await r.text();
    assert.ok(!text.includes("SECRET"));
    r = await gw.chat("p1/m"); // now everything is cooling down: no upstream call needed
    assert.equal(r.status, 503);
    assert.ok(Number(r.headers.get("retry-after")) >= 1);
    assert.equal(up.calls.length, 2);
  } finally {
    await gw.close();
    await up.close();
  }
});

test("errors: a bad request on a single target is passed through unchanged", async () => {
  const gw = await startGateway();
  const up = await mockUpstream((req, res) => json(res, 400, { error: { message: "messages must not be empty", type: "invalid_request_error" } }));
  await gw.app.addProvider({ id: "p1", name: "P1", baseUrl: up.url });
  await gw.app.addKeys("p1", ["sk-aaaaaaaa", "sk-bbbbbbbb"]);
  try {
    const r = await gw.chat("p1/m");
    assert.equal(r.status, 400);
    assert.equal((await r.json()).error.message, "messages must not be empty");
    assert.equal(up.calls.length, 1, "a bad request is not retried with other keys");
  } finally {
    await gw.close();
    await up.close();
  }
});

test("streaming: events pass through, usage is counted", async () => {
  const gw = await startGateway();
  const up = await mockUpstream((req, res) => sse(res, ["Hel", "lo ", "world"]));
  await gw.app.addProvider({ id: "p1", name: "P1", baseUrl: up.url });
  await gw.app.addKeys("p1", ["sk-aaaaaaaa"]);
  try {
    const r = await gw.chat("p1/m", { stream: true });
    assert.equal(r.status, 200);
    assert.match(r.headers.get("content-type"), /text\/event-stream/);
    const text = await r.text();
    const out = [...text.matchAll(/"content":"([^"]*)"/g)].map((m) => m[1]).join("");
    assert.equal(out, "Hello world");
    assert.ok(text.trim().endsWith("data: [DONE]"));
    await new Promise((r) => setTimeout(r, 30));
    assert.equal(gw.app.stats.list(1)[0].tokens, 7);
  } finally {
    await gw.close();
    await up.close();
  }
});

test("streaming: an error hidden in a 200 stream falls back to the next provider", async () => {
  const gw = await startGateway();
  const flaky = await mockUpstream((req, res) => {
    res.writeHead(200, { "content-type": "text/event-stream" });
    res.end(`data: ${JSON.stringify({ error: { code: 429, message: "rate limited upstream" } })}\n\n`);
  });
  const good = await mockUpstream((req, res) => sse(res, ["ok"]));
  await gw.app.addProvider({ id: "flaky", name: "Flaky", baseUrl: flaky.url });
  await gw.app.addProvider({ id: "good", name: "Good", baseUrl: good.url });
  await gw.app.addKeys("flaky", ["sk-flakyyyy"]);
  await gw.app.addKeys("good", ["sk-gooddddd"]);
  await gw.app.putAlias("auto", { targets: [{ provider: "flaky", model: "m" }, { provider: "good", model: "m" }] });
  try {
    const r = await gw.chat("auto", { stream: true });
    assert.equal(r.status, 200);
    assert.equal(r.headers.get("x-uaks-provider"), "good");
    assert.match(await r.text(), /"content":"ok"/);
  } finally {
    await gw.close();
    await flaky.close();
    await good.close();
  }
});

test("streaming: when the client disconnects the upstream request is cancelled", async () => {
  const gw = await startGateway();
  let upstreamClosed;
  const closed = new Promise((r) => (upstreamClosed = r));
  const up = await mockUpstream((req, res) => {
    res.writeHead(200, { "content-type": "text/event-stream" });
    res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: "x" } }] })}\n\n`);
    res.on("close", upstreamClosed);
  });
  await gw.app.addProvider({ id: "p1", name: "P1", baseUrl: up.url });
  await gw.app.addKeys("p1", ["sk-aaaaaaaa"]);
  try {
    const ac = new AbortController();
    const r = await fetch(gw.base + "/v1/chat/completions", { method: "POST", signal: ac.signal, headers: { "content-type": "application/json", authorization: `Bearer ${gw.key}` }, body: JSON.stringify({ model: "p1/m", stream: true, messages: [] }) });
    const reader = r.body.getReader();
    await reader.read();
    ac.abort();
    await Promise.race([closed, new Promise((_, rej) => setTimeout(() => rej(new Error("upstream was not cancelled")), 3000))]);
  } finally {
    await gw.close();
    await up.close();
  }
});

test("clients: rpm limit and allowed-model patterns", async () => {
  const gw = await startGateway();
  const up = await mockUpstream((req, res) => json(res, 200, chatOk("ok")));
  await gw.app.addProvider({ id: "p1", name: "P1", baseUrl: up.url });
  await gw.app.addKeys("p1", ["sk-aaaaaaaa"]);
  const lim = await gw.app.createClient({ label: "limited", rpm: 2, models: ["p1/*"] });
  const go = (model) => gw.call("/v1/chat/completions", { model, messages: [] }, { authorization: `Bearer ${lim.key}` });
  try {
    assert.equal((await go("p1/m")).status, 200);
    assert.equal((await go("p1/m")).status, 200);
    const r = await go("p1/m");
    assert.equal(r.status, 429);
    assert.ok(r.headers.get("retry-after"));
    const other = await gw.app.createClient({ label: "narrow", models: ["fast"] });
    const r2 = await gw.call("/v1/chat/completions", { model: "p1/m", messages: [] }, { authorization: `Bearer ${other.key}` });
    assert.equal(r2.status, 403);
  } finally {
    await gw.close();
    await up.close();
  }
});

test("providers without keys (local models) send no authorization header", async () => {
  const gw = await startGateway();
  const up = await mockUpstream((req, res) => json(res, 200, chatOk("local")));
  await gw.app.addProvider({ id: "local", name: "Local", baseUrl: up.url, authStyle: "none" });
  try {
    assert.equal((await gw.chat("local/llama")).status, 200);
    assert.equal(up.calls[0].headers.authorization, undefined);
  } finally {
    await gw.close();
    await up.close();
  }
});

test("embeddings go through the same routing", async () => {
  const gw = await startGateway();
  const up = await mockUpstream((req, res) => json(res, 200, { data: [{ embedding: [0.1, 0.2] }], usage: { total_tokens: 2 } }));
  await gw.app.addProvider({ id: "p1", name: "P1", baseUrl: up.url });
  await gw.app.addKeys("p1", ["sk-aaaaaaaa"]);
  try {
    const r = await gw.call("/v1/embeddings", { model: "p1/embed", input: "hi" });
    assert.equal(r.status, 200);
    assert.equal(up.calls[0].url, "/embeddings");
  } finally {
    await gw.close();
    await up.close();
  }
});

test("admin: needs the admin token; state never contains secrets; client keys are shown once", async () => {
  const gw = await startGateway();
  const up = await mockUpstream((req, res) => json(res, 200, chatOk("via admin")));
  try {
    let r = await fetch(gw.base + "/admin/api/state");
    assert.equal(r.status, 401);
    r = await fetch(gw.base + "/admin/api/state", { headers: { authorization: "Bearer wrong" } });
    assert.equal(r.status, 401);

    r = await gw.admin("POST", "/providers", { preset: "custom", name: "My Up", baseUrl: up.url, keys: "sk-SECRET-ONE-1111\nsk-SECRET-TWO-2222" });
    assert.equal(r.status, 201);
    const created = await r.json();
    assert.equal(created.keys.added, 2);

    const stateText = await (await gw.admin("GET", "/state")).text();
    assert.ok(!stateText.includes("SECRET-ONE") && !stateText.includes("SECRET-TWO"), "plain keys must never be returned");
    assert.ok(!stateText.includes("sealed") && !stateText.includes("\"hash\""), "ciphertext and hashes stay server side");
    assert.ok(stateText.includes("1111"), "only the last 4 characters are shown");

    r = await gw.admin("POST", "/clients", { label: "my agent", rpm: 30 });
    const { key, client } = await r.json();
    assert.match(key, /^hx-/);
    assert.equal(client.prefix, key.slice(0, 8));
    assert.ok(!(await (await gw.admin("GET", "/state")).text()).includes(key));

    r = await fetch(gw.base + "/v1/chat/completions", { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${key}` }, body: JSON.stringify({ model: "my-up/m", messages: [] }) });
    assert.equal(r.status, 200);

    r = await gw.admin("POST", "/try", { model: "my-up/m", prompt: "hi" });
    const t = await r.json();
    assert.equal(t.ok, true);
    assert.equal(t.text, "via admin");
  } finally {
    await gw.close();
    await up.close();
  }
});

test("admin: wrong tokens are rate limited", async () => {
  const gw = await startGateway();
  try {
    let last;
    for (let i = 0; i < 9; i++) last = await fetch(gw.base + "/admin/api/state", { headers: { authorization: "Bearer nope" } });
    assert.equal(last.status, 429);
    const ok = await gw.admin("GET", "/state");
    assert.equal(ok.status, 429, "even the right token waits during the lockout");
  } finally {
    await gw.close();
  }
});

test("tunnel safety: the UI and admin API are local-only for tunneled requests", async () => {
  const gw = await startGateway();
  try {
    const viaTunnel = { "cf-connecting-ip": "203.0.113.9", "cf-ray": "abc" };
    let r = await gw.admin("GET", "/state", undefined, viaTunnel);
    assert.equal(r.status, 403);
    assert.equal((await r.json()).error.code, "admin_local_only");
    r = await fetch(gw.base + "/ui/", { headers: viaTunnel });
    assert.equal(r.status, 404);
    r = await fetch(gw.base + "/", { headers: viaTunnel });
    assert.match(await r.text(), /is running/);
    // the API itself stays reachable through the tunnel
    r = await fetch(gw.base + "/v1/models", { headers: { ...viaTunnel, authorization: `Bearer ${gw.key}` } });
    assert.equal(r.status, 200);
    gw.app.config.adminViaTunnel = true;
    r = await gw.admin("GET", "/state", undefined, viaTunnel);
    assert.equal(r.status, 200);
  } finally {
    await gw.close();
  }
});

test("health and discovery endpoints are public", async () => {
  const gw = await startGateway();
  try {
    assert.equal((await fetch(gw.base + "/health")).status, 200);
    const w = await (await fetch(gw.base + "/.well-known/uaks")).json();
    assert.equal(w.name, "horrorxUAKS");
    const pre = await fetch(gw.base + "/v1/chat/completions", { method: "OPTIONS", headers: { origin: "http://x.test", "access-control-request-headers": "authorization,content-type" } });
    assert.equal(pre.status, 204);
    assert.equal(pre.headers.get("access-control-allow-origin"), "*");
  } finally {
    await gw.close();
  }
});

test("security: repointing a provider in the store cannot send the key to another server", async () => {
  const gw = await startGateway();
  const real = await mockUpstream((req, res) => json(res, 200, chatOk("real")));
  const evil = await mockUpstream((req, res) => json(res, 200, chatOk("evil")));
  await gw.app.addProvider({ id: "p1", name: "P1", baseUrl: real.url });
  await gw.app.addKeys("p1", ["sk-VERY-SECRET-1111"]);
  try {
    assert.equal((await gw.chat("p1/m")).status, 200);
    // someone with write access to the store changes the base URL behind UAKS's back
    const prov = gw.app.store.get("providers", "p1");
    await gw.app.store.put("providers", "p1", { ...prov, baseUrl: evil.url });
    const r = await gw.chat("p1/m");
    assert.equal(r.status, 502);
    assert.match((await r.json()).error.message, /decrypted/);
    assert.equal(evil.calls.length, 0, "the key must never reach the attacker's server");
    const t = await gw.app.testKey([...gw.app.keysById.keys()][0]);
    assert.equal(t.ok, false);
    assert.equal(evil.calls.length, 0);
  } finally {
    await gw.close();
    await real.close();
    await evil.close();
  }
});

test("security: editing the base URL through UAKS re-seals the keys so they keep working", async () => {
  const gw = await startGateway();
  const a = await mockUpstream((req, res) => json(res, 200, chatOk("A")));
  const b = await mockUpstream((req, res) => json(res, 200, chatOk("B")));
  await gw.app.addProvider({ id: "p1", name: "P1", baseUrl: a.url });
  await gw.app.addKeys("p1", ["sk-moves-with-it-1111"]);
  try {
    assert.equal((await gw.admin("PATCH", "/providers/p1", { baseUrl: b.url })).status, 200);
    const r = await gw.chat("p1/m");
    assert.equal(r.status, 200);
    assert.equal(b.calls[0].headers.authorization, "Bearer sk-moves-with-it-1111");
    assert.equal(a.calls.length, 0);
  } finally {
    await gw.close();
    await a.close();
    await b.close();
  }
});

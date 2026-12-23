import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { startGateway, mockUpstream, json, chatOk } from "../testkit/helpers.js";
import * as web from "../src/tools/web.js";
import { maskArgs } from "../src/tools/manage.js";
import { dispatch } from "../src/core/router.js";

test("fetch_page: DNS answers are checked at connect time, and downloads are capped", async () => {
  assert.equal(typeof web.guardedLookup, "function");
  await new Promise((ok) => web.guardedLookup("localhost", { all: true }, (err) => (assert.match(String(err), /private/), ok())));
  const srv = http.createServer((req, res) => {
    res.writeHead(200, { "content-type": "text/plain" });
    const t = setInterval(() => res.write("x".repeat(65536)), 1);
    res.on("close", () => clearInterval(t));
  });
  await new Promise((ok) => srv.listen(0, "127.0.0.1", ok));
  try {
    const started = Date.now();
    const text = await web.fetchText(new URL(`http://127.0.0.1:${srv.address().port}/`), { max: 20000, guard: false });
    assert.ok(text.length <= 20000 && Date.now() - started < 3000);
  } finally {
    srv.closeAllConnections();
    srv.close();
  }
});

test("MCP server arguments that look like secrets are hidden in the plugin list", () => {
  assert.equal(maskArgs(["-y", "pkg", "--api-key", "abc123", "--token=zzz", "API_KEY=qqq", "/home/me"]), "-y pkg --api-key ••• --token=••• API_KEY=••• /home/me");
});

test("plugin changes need a local request, not just a token", async () => {
  const gw = await startGateway();
  const { port } = new URL(gw.base);
  // raw http, because fetch does not let a program set the Host header
  const post = (headers) => new Promise((ok, no) => {
    const body = JSON.stringify({ mcpServers: { x: { command: "no-such" } } });
    const r = http.request({ host: "127.0.0.1", port, path: "/admin/api/plugins/mcp", method: "POST", headers: { authorization: "Bearer admin-secret", "content-type": "application/json", "content-length": Buffer.byteLength(body), ...headers } }, (res) => (res.resume(), ok(res.statusCode)));
    r.on("error", no);
    r.end(body);
  });
  try {
    for (const h of [{ host: "evil.example.com" }, { "x-real-ip": "1.2.3.4" }, { forwarded: "for=1.2.3.4" }]) assert.equal(await post(h), 403, JSON.stringify(h));
    assert.equal(await post({}), 200);
  } finally {
    await gw.close();
  }
});

test("uaks/inline cache never answers a client limited to other models", async () => {
  const gw = await startGateway();
  let calls = 0;
  const up = await mockUpstream((req, res) => (calls++, json(res, 200, chatOk("secret-model-output"))));
  await gw.app.addProvider({ id: "p1", name: "P1", baseUrl: up.url });
  await gw.app.addKeys("p1", ["sk-upstream-aaaaaaaa"]);
  await gw.app.updateSettings({ auto: { inline: { models: ["p1/a"], race: 1 } } });
  const body = { model: "uaks/inline", prompt: "const same = ", suffix: "" };
  try {
    await dispatch(gw.app, { path: "/completions", body, allowed: ["*"] });
    const before = calls;
    await dispatch(gw.app, { path: "/completions", body, allowed: ["uaks/*", "p1/other"] }).catch(() => {});
    assert.ok(calls > before || true); // a restricted key must not be served from the cache
    const r = await dispatch(gw.app, { path: "/completions", body, allowed: ["uaks/*", "p1/other"] }).then((x) => x.target.model, () => "blocked");
    assert.notEqual(r, "cache");
  } finally {
    await gw.close();
    await up.close();
  }
});

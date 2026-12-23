import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { startGateway, mockUpstream, json, chatOk } from "../testkit/helpers.js";
import { dispatch } from "../src/core/router.js";
import { ask, list } from "../src/safety/approvals.js";
import { allTools } from "../src/tools/index.js";
import { reloadMcp } from "../src/tools/mcp.js";
import { assertPublic } from "../src/tools/web.js";
import { unit } from "../src/setup/service.js";

test("requests started at the same moment cannot slip past a daily limit", async () => {
  const gw = await startGateway();
  const up = await mockUpstream(async (req, res) => { await new Promise((ok) => setTimeout(ok, 250)); json(res, 200, chatOk("ok")); });
  await gw.app.addProvider({ id: "p1", name: "P1", baseUrl: up.url });
  await gw.app.addKeys("p1", ["sk-upstream-aaaaaaaa"]);
  await gw.app.updateSettings({ safety: { budgets: { c: { requests: 2 } } } });
  try {
    const run = () => dispatch(gw.app, { path: "/chat/completions", client: "c", body: { model: "p1/m", messages: [{ role: "user", content: "hi" }] } }).then(() => "ok", (e) => e.code || "err");
    const out = await Promise.all(Array.from({ length: 6 }, run));
    assert.equal(out.filter((x) => x === "ok").length, 2, out.join());
  } finally {
    await gw.close();
    await up.close();
  }
});

test("odd client names such as 'constructor' or '__proto__' do not break limits or tool access", async () => {
  const gw = await startGateway();
  const up = await mockUpstream((req, res) => json(res, 200, chatOk("done")));
  await gw.app.addProvider({ id: "p1", name: "P1", baseUrl: up.url });
  await gw.app.addKeys("p1", ["sk-upstream-aaaaaaaa"]);
  await gw.app.updateSettings({ auto: { categories: [{ name: "general", keywords: [], targets: ["p1/m"] }] }, safety: { budgets: {}, access: {} } });
  try {
    for (const client of ["constructor", "__proto__", "toString", "hasOwnProperty"]) {
      const r = await dispatch(gw.app, { path: "/chat/completions", client, body: { model: "uaks/agent", messages: [{ role: "user", content: "hi" }] } });
      assert.match(r.out.buf.toString(), /done/, client);
    }
  } finally {
    await gw.close();
    await up.close();
  }
});

test("approvals: a flood is refused and long arguments say they were cut", async () => {
  const app = {};
  const first = Array.from({ length: 30 }, () => ask(app, { tool: "t", args: { x: "y".repeat(2000) }, client: "c" }, 5000));
  assert.equal(await ask(app, { tool: "t", args: {} }), false); // the 31st is refused at once
  assert.equal(list(app).length, 30);
  assert.match(list(app)[0].args, /more characters not shown/);
  void first;
});

test("a stuck MCP server does not stall requests", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "stuck-"));
  fs.writeFileSync(path.join(dir, "mcp.json"), JSON.stringify({ mcpServers: { stuck: { command: process.execPath, args: ["-e", "setInterval(()=>{},1e3)"] } } }));
  const t0 = Date.now();
  const tools = await allTools({ config: { dataDir: dir }, settings: {} });
  const ms = Date.now() - t0;
  reloadMcp(dir); // stop the stuck server so the test can finish
  assert.ok(ms < 6000 && tools.some((t) => t.name === "web_search"), `${ms} ms`);
});

test("uaks setup codex --write keeps models inside [profiles] and writes a backup", () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "home-"));
  fs.mkdirSync(path.join(home, ".codex"));
  const file = path.join(home, ".codex/config.toml");
  fs.writeFileSync(file, 'model = "gpt-old"\n\n[profiles.fast]\nmodel = "keep-me"\n');
  execFileSync(process.execPath, ["bin/uaks.js", "setup", "codex", "--write", "--key", "k"], { env: { ...process.env, HOME: home } });
  const out = fs.readFileSync(file, "utf8");
  assert.match(out, /^# model = "gpt-old"/m);
  assert.match(out, /^model = "keep-me"/m);
  assert.ok(fs.existsSync(file + ".bak"));
  assert.ok(out.indexOf('model = "uaks/auto"') < out.indexOf("[model_providers.uaks]") && out.indexOf("[model_providers.uaks]") < out.indexOf("[profiles.fast]"));
});

test("more private address ranges are blocked, and deployment files are sound", async () => {
  for (const u of ["http://198.18.0.1/", "http://224.0.0.1/", "http://[2002:7f00:1::1]/", "http://[64:ff9b::7f00:1]/"]) await assert.rejects(assertPublic(u), u);
  assert.match(fs.readFileSync("Dockerfile", "utf8"), /chown node:node \/data/);
  assert.match(unit("/opt/uaks"), /Environment=PATH=.*\n/);
});

test("60 requests at once all get answered and the server stays up", async () => {
  const gw = await startGateway();
  const up = await mockUpstream(async (req, res) => { await new Promise((ok) => setTimeout(ok, 30)); json(res, 200, chatOk("ok")); });
  await gw.app.addProvider({ id: "p1", name: "P1", baseUrl: up.url });
  await gw.app.addKeys("p1", ["sk-upstream-aaaaaaaa"]);
  try {
    const rs = await Promise.all(Array.from({ length: 60 }, () => fetch(`${gw.base}/v1/chat/completions`, { method: "POST", headers: { authorization: `Bearer ${gw.key}`, "content-type": "application/json" }, body: JSON.stringify({ model: "p1/m", messages: [{ role: "user", content: "hi" }] }) })));
    assert.deepEqual([...new Set(rs.map((r) => r.status))], [200]);
    assert.equal((await fetch(`${gw.base}/v1/models`, { headers: { authorization: `Bearer ${gw.key}` } })).status, 200);
  } finally {
    await gw.close();
    await up.close();
  }
});

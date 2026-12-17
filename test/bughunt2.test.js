import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { startGateway, mockUpstream } from "../testkit/helpers.js";
import { FileStore } from "../src/store/file.js";
import { mapModel } from "../src/compat/model.js";

test("a half written vault file does not crash the server", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "v-"));
  const store = new FileStore({ dir });
  await store.init();
  await store.put("meta", "a", { x: 1 });
  let crashed = false;
  const onErr = () => (crashed = true);
  process.prependListener("uncaughtException", onErr);
  fs.writeFileSync(store.file, "{ broken");
  await new Promise((ok) => setTimeout(ok, 1600));
  process.removeListener("uncaughtException", onErr);
  await store.close();
  assert.equal(crashed, false);
  assert.equal(store.get("meta", "a").x, 1);
});

test("a cut-off provider stream is reported as an error", async () => {
  const gw = await startGateway();
  const up = await mockUpstream((req, res) => {
    res.writeHead(200, { "content-type": "text/event-stream" });
    res.end('data: {"choices":[{"delta":{"content":"half"}}]}\n\n');
  });
  await gw.app.addProvider({ id: "p1", name: "P1", baseUrl: up.url });
  await gw.app.addKeys("p1", ["sk-upstream-aaaaaaaa"]);
  try {
    for (const path of ["/v1/messages", "/v1/chat/completions"]) {
      const r = await gw.call(path, { model: "p1/m", stream: true, messages: [{ role: "user", content: "hi" }] });
      assert.match(await r.text(), /"error"/, path);
    }
  } finally {
    await gw.close();
    await up.close();
  }
});

test("a configured fallback route still wins for unknown CLI model names", () => {
  assert.equal(mapModel({ aliases: new Map(), settings: { fallbackAlias: "super" } }, "claude-x"), "claude-x");
});

test("a stalled stream is given up on", async () => {
  const { idleReader } = await import("../src/core/idle.js");
  await assert.rejects(idleReader({ read: () => new Promise(() => {}) }, 30).read(), /no data/);
});

test("bad admin input is a 400, not a 500", async () => {
  const gw = await startGateway();
  try {
    const headers = { authorization: `Bearer ${gw.app.config.adminToken}`, "content-type": "application/json" };
    for (const [method, p, body] of [["POST", "/providers", "null"], ["POST", "/auto/preview", "null"], ["DELETE", "/aliases/%E0%A4%A", undefined]]) {
      const r = await fetch(`${gw.base}/admin/api${p}`, { method, headers, body });
      assert.equal(r.status, 400, p);
    }
  } finally {
    await gw.close();
  }
});

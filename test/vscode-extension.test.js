import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { startGateway, mockUpstream, json, chatOk } from "../testkit/helpers.js";

const require = createRequire(import.meta.url);
const calls = { items: [], asked: 0 };
const mock = {
  Range: class { constructor(a, b) { this.a = a; this.b = b; } },
  Position: class { constructor(line, ch) { this.line = line; this.character = ch; } },
  InlineCompletionItem: class { constructor(text, range) { this.insertText = text; this.range = range; } },
  workspace: { getConfiguration: () => ({ get: (k, d) => ({ baseUrl: mock.base, model: "uaks/inline", debounceMs: 5, enabled: true, maxTokens: 64 })[k] ?? d }) },
  window: { showInputBox: async () => (calls.asked++, undefined) },
};
const Module = require("node:module");
const load = Module._load;
Module._load = (req, ...rest) => (req === "vscode" ? mock : load(req, ...rest));
const { createProvider } = require("../vscode-extension/src/provider.js");
const { isSecretFile } = require("../vscode-extension/src/client.js");

test("extension: secret files are skipped", () => {
  for (const f of ["/p/.env", "C:\\p\\id_rsa", "/p/server.pem", "/p/credentials.json"]) assert.ok(isSecretFile(f), f);
  assert.ok(!isSecretFile("/p/app.js"));
});

test("extension: a suggestion comes back as ghost text; typing on cancels", async () => {
  const gw = await startGateway();
  const up = await mockUpstream((req, res) => json(res, 200, chatOk("return a + b;")));
  await gw.app.addProvider({ id: "p1", name: "P1", baseUrl: up.url });
  await gw.app.addKeys("p1", ["sk-upstream-aaaaaaaa"]);
  await gw.app.updateSettings({ auto: { inline: { models: ["p1/fast"], race: 1 } } });
  mock.base = gw.base;
  const doc = { fileName: "/p/app.js", getText: () => "function add(a, b) { " };
  const status = { on() {}, problem() {} };
  const pos = new mock.Position(0, 21);
  const live = { isCancellationRequested: false, onCancellationRequested: () => {} };
  try {
    const noKey = createProvider({ secrets: { get: async () => undefined } }, status);
    assert.equal(await noKey.provideInlineCompletionItems(doc, pos, {}, live), null);
    assert.equal(calls.asked, 1); // it asks for the key once
    const p = createProvider({ secrets: { get: async () => gw.key } }, status);
    const items = await p.provideInlineCompletionItems(doc, pos, {}, live);
    assert.equal(items[0].insertText, "return a + b;");
    const gone = { isCancellationRequested: true, onCancellationRequested: () => {} };
    assert.equal(await p.provideInlineCompletionItems(doc, pos, {}, gone), null);
  } finally {
    await gw.close();
    await up.close();
  }
});

test("extension: the key is not sent over plain http to another computer", async () => {
  const { isSafeUrl, complete } = require("../vscode-extension/src/client.js");
  for (const u of ["https://uaks.example.com", "http://127.0.0.1:8787", "http://localhost:8787/"]) assert.ok(isSafeUrl(u), u);
  for (const u of ["http://192.168.1.5:8787", "http://evil.example.com", "http://127.0.0.1.evil.com"]) assert.ok(!isSafeUrl(u), u);
  await assert.rejects(complete({ base: "http://evil.example.com", key: "k", model: "m", prefix: "", suffix: "", maxTokens: 8 }), /https/);
});

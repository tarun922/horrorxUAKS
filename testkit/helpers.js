import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { App } from "../src/app.js";
import { FileStore } from "../src/store/file.js";
import { createServer } from "../src/server.js";
import { loadConfig } from "../src/config.js";

const dirs = [];
export const tmpDir = () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "uaks-test-"));
  dirs.push(d);
  return d;
};
process.on("exit", () => dirs.forEach((d) => fs.rmSync(d, { recursive: true, force: true })));

export const chatOk = (text, extra = {}) => ({
  id: "chatcmpl-test",
  object: "chat.completion",
  choices: [{ index: 0, message: { role: "assistant", content: text }, finish_reason: "stop" }],
  usage: { prompt_tokens: 3, completion_tokens: 2, total_tokens: 5 },
  ...extra,
});

/** a fake provider. handler(req, res, body, calls) decides the answer. */
export async function mockUpstream(handler) {
  const calls = [];
  const srv = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    let body = null;
    try {
      body = chunks.length ? JSON.parse(Buffer.concat(chunks)) : null;
    } catch {}
    calls.push({ url: req.url, method: req.method, headers: req.headers, body });
    await handler(req, res, body, calls);
  });
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  return { url: `http://127.0.0.1:${srv.address().port}`, calls, close: () => new Promise((r) => { srv.closeAllConnections?.(); srv.close(r); }) };
}
export const json = (res, status, obj, headers = {}) => {
  res.writeHead(status, { "content-type": "application/json", ...headers });
  res.end(JSON.stringify(obj));
};

export async function startGateway(over = {}) {
  const dir = tmpDir();
  const config = { ...loadConfig({}), dataDir: dir, masterKey: "test-master-key", adminToken: "admin-secret", port: 0, ...over };
  const app = new App({ config, store: over.store || new FileStore({ dir }), logger: { error() {}, log() {} } });
  await app.init();
  const server = createServer(app);
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  config.port = server.address().port;
  const { key } = await app.createClient({ label: "test" });
  const call = (p, body, headers = {}) =>
    fetch(base + p, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${key}`, ...headers }, body: JSON.stringify(body) });
  const chat = (model, extra = {}) => call("/v1/chat/completions", { model, messages: [{ role: "user", content: "hi" }], ...extra });
  const admin = (method, p, body, headers = {}) =>
    fetch(base + "/admin/api" + p, { method, headers: { authorization: "Bearer admin-secret", "content-type": "application/json", ...headers }, body: body ? JSON.stringify(body) : undefined });
  return { app, server, base, key, chat, call, admin, dir, close: async () => { server.closeAllConnections?.(); await new Promise((r) => server.close(r)); await app.close(); } };
}

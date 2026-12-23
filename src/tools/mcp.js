/** minimal MCP client over stdio; servers come only from <dataDir>/mcp.json on this machine */
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import readline from "node:readline";

function start({ command, args = [], env = {} }) {
  const child = spawn(command, args, { env: { PATH: process.env.PATH, HOME: process.env.HOME, ...env }, stdio: ["pipe", "pipe", "ignore"] });
  const waiting = new Map();
  let id = 0;
  const fail = (why) => {
    for (const w of waiting.values()) w.reject(new Error(why));
    waiting.clear();
    child.dead = true;
  };
  child.on("error", (e) => fail(e.message));
  child.on("exit", () => fail("MCP server exited"));
  child.stdin.on("error", () => {});
  readline.createInterface({ input: child.stdout }).on("line", (line) => {
    let m;
    try {
      m = JSON.parse(line);
    } catch {
      return;
    }
    const w = waiting.get(m.id);
    if (!w || m.method) return;
    waiting.delete(m.id);
    if (m.error) w.reject(new Error(m.error.message));
    else w.resolve(m.result);
  });
  const send = (msg) => child.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...msg }) + "\n");
  const request = (method, params) =>
    new Promise((resolve, reject) => {
      if (child.dead) return reject(new Error("MCP server is not running"));
      const n = ++id;
      const timer = setTimeout(() => (waiting.delete(n), reject(new Error(`MCP ${method} timed out`))), 90_000);
      const done = (fn) => (v) => (clearTimeout(timer), fn(v));
      waiting.set(n, { resolve: done(resolve), reject: done(reject) });
      send({ id: n, method, params });
    });
  return { child, request, notify: (method) => send({ method }) };
}

process.on("exit", () => {
  for (const list of children.values()) for (const c of list) c.kill();
});
const running = new Map(); // dataDir -> promise of tools
const children = new Map(); // dataDir -> processes

export function readServers(dataDir) {
  try {
    return JSON.parse(fs.readFileSync(path.join(dataDir, "mcp.json"), "utf8")).mcpServers || {};
  } catch (e) {
    if (e.code !== "ENOENT") console.error("[uaks] mcp.json:", e.message);
    return {};
  }
}

export function reloadMcp(dataDir) {
  for (const c of children.get(dataDir) || []) c.kill();
  children.delete(dataDir);
  running.delete(dataDir);
  done.delete(dataDir);
}

async function connect(dataDir) {
  const servers = readServers(dataDir);
  const tools = [];
  for (const [name, cfg] of Object.entries(servers)) {
    try {
      const s = start(cfg);
      if (!children.has(dataDir)) children.set(dataDir, []);
      children.get(dataDir).push(s.child);
      s.child.unref();
      s.child.stdin.unref?.();
      s.child.stdout.unref?.(); // idle MCP servers must not keep UAKS from exiting
      await s.request("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "uaks", version: "1" } });
      s.notify("notifications/initialized");
      for (const t of (await s.request("tools/list", {})).tools || [])
        tools.push({
          server: name,
          name: `${name}__${t.name}`.replace(/[^\w-]/g, "_").slice(0, 64),
          description: t.description || t.name,
          parameters: t.inputSchema,
          run: async (args) => (await s.request("tools/call", { name: t.name, arguments: args })).content,
        });
    } catch (e) {
      console.error(`[uaks] MCP server ${name}:`, e.message);
    }
  }
  return tools;
}

const done = new Map(); // dataDir -> tools, once connecting has finished

/** the tools if every server has finished starting, otherwise null */
export const mcpIfReady = (dataDir) => done.get(dataDir) ?? null;

export function mcpTools(dataDir) {
  if (!running.has(dataDir)) running.set(dataDir, connect(dataDir).then((t) => (done.set(dataDir, t), t)));
  return running.get(dataDir);
}

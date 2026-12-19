/** admin routes for the Plugins page: MCP servers and skills */
import fs from "node:fs";
import path from "node:path";
import { HttpError } from "../util.js";
import { mcpTools, reloadMcp, readServers } from "./mcp.js";
import { DEFAULT_TOOLS } from "./config.js";
import { BUILTIN_NAMES } from "./index.js";
import { listSkills } from "./skills.js";
import { startInstall, jobOf } from "./jobs.js";

const NAME = /^[\w-]{1,32}$/;

function writeServers(dir, servers) {
  fs.writeFileSync(path.join(dir, "mcp.json"), JSON.stringify({ mcpServers: servers }, null, 2), { mode: 0o600 });
  reloadMcp(dir);
}

export async function managePlugins(app, method, p, body) {
  const dir = app.config.dataDir;
  if (method === "GET" && p === "/plugins/tools") return { tools: app.settings.tools || DEFAULT_TOOLS, builtin: BUILTIN_NAMES };
  if (method === "GET" && p === "/plugins/job") return { job: jobOf(dir) };
  if (method === "GET") {
    const tools = (await mcpTools(dir)).map((t) => t.name);
    // env values may hold secrets, so only names, commands and arguments are returned
    const servers = Object.entries(readServers(dir)).map(([name, s]) => ({ name, command: [s.command, ...(s.args || [])].join(" "), tools: tools.filter((t) => t.startsWith(name + "__")) }));
    const skills = listSkills(path.join(dir, "skills"));
    return { servers, skillCount: skills.length, job: jobOf(dir) };
  }
  if (p === "/plugins/search" && method === "POST") {
    const q = String(body.q || "").toLowerCase();
    const found = listSkills(path.join(dir, "skills")).filter((s) => `${s.name} ${s.description}`.toLowerCase().includes(q));
    return { total: found.length, skills: found.slice(0, 30) };
  }
  if (p === "/plugins/mcp" && method === "POST") {
    const add = Object.entries(body.mcpServers || {});
    if (!add.length || add.some(([n, s]) => !NAME.test(n) || typeof s?.command !== "string" || !Array.isArray(s.args || [])))
      throw new HttpError(400, 'Paste {"mcpServers": {"name": {"command": "...", "args": []}}}. Names use letters, digits, - and _.');
    writeServers(dir, { ...readServers(dir), ...Object.fromEntries(add) });
    return { added: add.map(([n]) => n) };
  }
  if (p.startsWith("/plugins/mcp/") && method === "DELETE") {
    const servers = readServers(dir);
    delete servers[p.slice("/plugins/mcp/".length)];
    writeServers(dir, servers);
    return {};
  }
  if (p === "/plugins/skills" && method === "POST") {
    return { job: startInstall(dir, String(body.repo || ""), String(body.filter || "")) };
  }
  if (p.startsWith("/plugins/skills/") && method === "DELETE") {
    const name = p.slice("/plugins/skills/".length);
    if (!/^[\w.-]+$/.test(name) || name.startsWith(".")) throw new HttpError(400, "Unknown skill.");
    fs.rmSync(path.join(dir, "skills", name), { recursive: true, force: true });
    return {};
  }
  throw new HttpError(404, "No such plugin route.");
}

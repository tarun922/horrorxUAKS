import path from "node:path";
import { webSearch, fetchPage } from "./web.js";
import { searchSkills, readSkill } from "./skills.js";
import { calculate } from "./calc.js";
import { mcpTools, mcpIfReady } from "./mcp.js";

const waited = new Set(); // directories where starting the servers already took too long once
import { DEFAULT_TOOLS } from "./config.js";

const tool = (name, description, props, run, group = "built-in") => ({ name, group, description, parameters: { type: "object", properties: Object.fromEntries(props.map((p) => [p, { type: "string" }])), required: props }, run });

const builtin = (skills) => [
  tool("web_search", "Search the web with DuckDuckGo. Use for anything recent or unknown.", ["query"], webSearch),
  tool("fetch_page", "Read the text of a public web page.", ["url"], fetchPage),
  tool("calculate", "Evaluate arithmetic with + - * / % ** and parentheses.", ["expression"], ({ expression }) => calculate(expression)),
  tool("current_time", "Current date and time (UTC).", [], () => new Date().toISOString()),
];

export const BUILTIN_NAMES = ["web_search", "fetch_page", "calculate", "current_time"];

/** only what the Tools settings leave switched on */
export async function allTools(app) {
  const cfg = app.settings.tools || DEFAULT_TOOLS;
  if (!cfg.enabled) return [];
  const skills = path.join(app.config.dataDir, "skills");
  const list = builtin().filter((t) => cfg.builtin?.[t.name] !== false);
  if (cfg.skills !== false) list.push(
    tool("search_skills", "Find instruction guides (skills) for a kind of task.", ["query"], ({ query }) => searchSkills(skills, query), "skills"),
    tool("read_skill", "Read one skill by name.", ["name"], ({ name }) => readSkill(skills, name), "skills"));
  // a server that is slow to start is skipped for now instead of making every request wait
  const dir = app.config.dataDir;
  let mcp = mcpIfReady(dir);
  if (!mcp && !waited.has(dir)) {
    mcp = await Promise.race([mcpTools(dir), new Promise((ok) => setTimeout(() => ok(null), 3000).unref())]);
    if (!mcp) waited.add(dir); // later requests do not wait again; the servers join once they are up
  }
  mcp ||= mcpIfReady(dir) || [];
  for (const t of mcp) if (cfg.mcp?.[t.server] !== false) list.push({ ...t, group: t.server });
  return list;
}

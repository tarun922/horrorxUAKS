import { api } from "../auto/api.js";
import { toast } from "./toast.js";
import { drawServers, bindMcp } from "./mcp.js";
import { drawTools } from "./tools.js";
import { drawSkills, bindSkills, follow } from "./skills.js";

let count = 0;

async function load() {
  const d = await api("/plugins");
  drawServers(d.servers, load);
  await drawTools(d.servers);
  count = d.skillCount;
  await drawSkills(count, load);
  return d;
}

bindMcp(load);
bindSkills(load, () => count);
load().then((d) => d.job?.state === "running" && follow(d.job, load)).catch((e) => toast(e.message, "bad"));

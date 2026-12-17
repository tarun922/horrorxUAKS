import { api } from "../auto/api.js";
import { toast } from "./toast.js";
import { drawServers, bindMcp } from "./mcp.js";
import { drawSkills, bindSkills, follow } from "./skills.js";

async function load() {
  const d = await api("/plugins");
  drawServers(d.servers, load);
  drawSkills(d.skills, load);
  return d;
}

bindMcp(load);
bindSkills(load);
load().then((d) => d.job?.state === "running" && follow(d.job, load)).catch((e) => toast(e.message, "bad"));

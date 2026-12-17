import { classify } from "./classify.js";

export function plan(app, cfg, body, path = "/chat/completions") {
  const cat = classify(body, cfg.categories);
  const routes = [...app.aliases.values()].filter((a) => a.enabled !== false).map((a) => a.id);
  const targets = cat.targets.length ? cat.targets : routes;
  const council = cat.mode === "council" && !cfg.saver && targets.length > 1 && path.endsWith("/chat/completions") && !body.tools?.length;
  return { category: cat.name, targets, mode: council ? "council" : "single", judge: council ? cfg.judge : "" };
}

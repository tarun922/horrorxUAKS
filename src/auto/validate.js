import { HttpError } from "../util.js";

export function validateAuto(app, cfg) {
  const known = (t) => app.aliases.has(t) || (t.indexOf("/") > 0 && app.providers.has(t.slice(0, t.indexOf("/"))));
  const problems = [];
  const names = new Set();
  if (!cfg.categories.length) problems.push("Keep at least one category.");
  for (const c of cfg.categories) {
    if (names.has(c.name)) problems.push(`Two categories are named "${c.name}".`);
    names.add(c.name);
    for (const t of c.targets) if (!known(t)) problems.push(`${c.name}: unknown target "${t}".`);
  }
  if (cfg.judge && !known(cfg.judge)) problems.push(`Unknown judge "${cfg.judge}".`);
  for (const t of [...(cfg.multi?.models || []), cfg.multi?.lead, ...(cfg.inline?.models || []), ...(cfg.inline?.rawModels || []), ...(cfg.inline?.embedModels || [])].filter(Boolean)) if (!known(t)) problems.push(`unknown model "${t}".`);
  if (problems.length) throw new HttpError(400, problems.join(" "), { code: "invalid_auto_config" });
}

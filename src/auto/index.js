import { HttpError } from "../util.js";
import { DEFAULT_AUTO } from "./config.js";
import { classify } from "./classify.js";
import { council } from "./council.js";

export const AUTO_MODEL = "uaks/auto";
export const isAuto = (m) => m === AUTO_MODEL || m === "auto-orchestrate";

export async function autoDispatch(app, args, run) {
  const cfg = app.settings.auto || DEFAULT_AUTO;
  if (!cfg.enabled) throw new HttpError(404, "uaks/auto is switched off.", { code: "model_not_found" });
  const cat = classify(args.body, cfg.categories);
  // categories without targets borrow every enabled route, so auto works before any setup
  const routes = [...app.aliases.values()].filter((a) => a.enabled !== false).map((a) => a.id);
  const targets = cat.targets.length ? cat.targets : routes;
  if (!targets.length) throw new HttpError(400, "uaks/auto has no targets. Add them at /ui/auto.", { code: "auto_not_configured" });
  const canCouncil = cat.mode === "council" && targets.length > 1 && args.path.endsWith("/chat/completions") && !args.body.tools?.length;
  if (canCouncil) return council(app, args, targets, cfg.judge, run);
  return run(app, { ...args, body: { ...args.body, model: targets.join(",") } });
}

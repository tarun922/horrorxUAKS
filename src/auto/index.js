import { HttpError } from "../util.js";
import { DEFAULT_AUTO } from "./config.js";
import { plan } from "./plan.js";
import { council } from "./council.js";

export const AUTO_MODEL = "uaks/auto";
export const isAuto = (m) => m === AUTO_MODEL || m === "auto-orchestrate";

export async function autoDispatch(app, args, run) {
  const cfg = app.settings.auto || DEFAULT_AUTO;
  if (!cfg.enabled) throw new HttpError(404, "uaks/auto is switched off. Turn it on at /ui/auto.", { code: "model_not_found" });
  // categories without targets borrow every enabled route, so auto works before any setup
  const p = plan(app, cfg, args.body, args.path);
  if (!p.targets.length) throw new HttpError(400, `uaks/auto has no targets for "${p.category}". Add them at /ui/auto.`, { code: "auto_not_configured" });
  if (p.mode === "council") return council(app, args, p.targets, p.judge, run);
  return run(app, { ...args, body: { ...args.body, model: p.targets.join(",") } });
}

/** uaks/raw: /v1/completions passed through untouched, for editors that send model-specific prompts (Zed Zeta, Sweep) */
import { HttpError } from "../util.js";
import { DEFAULT_INLINE } from "./config.js";

export const RAW_MODEL = "uaks/raw";

export function rawDispatch(app, args, run) {
  const models = (app.settings.auto?.inline || DEFAULT_INLINE).rawModels || [];
  if (!models.length) throw new HttpError(400, "uaks/raw has no models. Add completion models (for example a local Zeta or Codestral) at /ui/auto.", { code: "raw_not_configured" });
  return run(app, { ...args, body: { ...args.body, model: models.join(",") } });
}

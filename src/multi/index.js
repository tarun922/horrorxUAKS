import { HttpError } from "../util.js";
import { DEFAULT_MULTI } from "./config.js";
import { askAdvisors } from "./advisors.js";
import { withBrief } from "./brief.js";
import { looksBroken } from "./check.js";

export const MULTI_MODEL = "uaks/multi";

export async function multiDispatch(app, args, run) {
  const cfg = app.settings.auto?.multi || DEFAULT_MULTI;
  const routes = [...app.aliases.values()].filter((a) => a.enabled !== false).map((a) => a.id);
  const models = cfg.models.length ? cfg.models : routes.slice(0, 3);
  if (!models.length) throw new HttpError(400, "uaks/multi has no models. Add them at /ui/auto.", { code: "multi_not_configured" });
  const chain = [...new Set([cfg.lead, ...models].filter(Boolean))].join(",");
  const lead = (messages) => run(app, { ...args, body: { ...args.body, model: chain, ...(messages && { messages }) } });
  // consult only on a new request from the user, not on every tool step of an agent loop
  const fresh = args.path.endsWith("/chat/completions") && args.body.messages?.at(-1)?.role === "user";
  if (!fresh || models.length < 2) return lead();

  const drafts = await askAdvisors(app, args, models, run, cfg.waitSeconds * 1000);
  if (args.signal?.aborted) throw new HttpError(499, "Client closed the request.", { code: "client_closed" });
  if (!drafts.length) return lead();
  const spent = drafts.flatMap((d) => d.result.attempts);
  const hasTools = !!args.body.tools?.length;
  const spare = !hasTools && drafts.find((d) => d.complete);
  const useSpare = () => ({ ...spare.result, out: { ...spare.result.out, wantsStream: !!args.stream }, attempts: spent });
  try {
    const final = await lead(withBrief(args.body.messages, drafts, hasTools));
    // live streams are already on their way, so only finished answers can be checked
    if (spare && !final.out.stream && looksBroken(final)) return useSpare();
    final.attempts = [...spent, ...final.attempts];
    return final;
  } catch (e) {
    if (!spare || args.signal?.aborted) throw e;
    return useSpare();
  }
}

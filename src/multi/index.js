import { HttpError } from "../util.js";
import { DEFAULT_MULTI } from "./config.js";
import { askAdvisors } from "./advisors.js";
import { withBrief } from "./brief.js";
import { sumInto } from "../core/usage.js";
import { review } from "./review.js";
import { looksBroken } from "./check.js";

export const MULTI_MODEL = "uaks/multi";

export async function multiDispatch(app, args, run) {
  const cfg = app.settings.auto?.multi || DEFAULT_MULTI;
  const routes = [...app.aliases.values()].filter((a) => a.enabled !== false).map((a) => a.id);
  // saver mode spends fewer free requests: two proposals, no review
  const saver = !!app.settings.auto?.saver;
  const models = (cfg.models.length ? cfg.models : routes).slice(0, saver ? 2 : 3);
  if (!models.length) throw new HttpError(400, "uaks/multi has no models. Add them at /ui/auto.", { code: "multi_not_configured" });
  const chain = [...new Set([cfg.lead, ...models].filter(Boolean))].join(",");
  const lead = (messages, extra) => run(app, { ...args, ...extra, body: { ...args.body, model: chain, ...(messages && { messages }), ...(extra && { stream: false, stream_options: undefined }) } });
  // consult only on a new request from the user, not on every tool step of an agent loop
  const fresh = args.path.endsWith("/chat/completions") && args.body.messages?.at(-1)?.role === "user";
  if (!fresh || models.length < 2) return lead();

  const drafts = await askAdvisors(app, args, models, run, cfg.waitSeconds * 1000);
  if (args.signal?.aborted) throw new HttpError(499, "Client closed the request.", { code: "client_closed" });
  if (!drafts.length) return lead();
  const spent = drafts.flatMap((d) => d.result.attempts);
  const hasTools = !!args.body.tools?.length;
  const spare = !hasTools && drafts.find((d) => d.complete);
  const useSpare = () => sumInto({ ...spare.result, out: { ...spare.result.out, wantsStream: !!args.stream }, attempts: spent }, drafts.filter((d) => d !== spare).map((d) => d.result));
  try {
    // a review needs the whole answer, so with review on the reply is not streamed live
    const checking = cfg.review && !saver && !hasTools;
    let final = await lead(withBrief(args.body.messages, drafts, hasTools), checking ? { stream: false } : undefined);
    if (checking) {
      const reviewer = drafts.find((d) => d.model !== cfg.lead)?.model || models[0];
      final = await review(app, args, final, reviewer, run, (msgs) => lead(msgs, { stream: false })).catch(() => final);
      final = { ...final, out: { ...final.out, wantsStream: !!args.stream } };
    }
    // live streams are already on their way, so only finished answers can be checked
    if (spare && !final.out.stream && looksBroken(final)) return useSpare();
    const withAdvisors = sumInto(final, drafts.map((d) => d.result));
    withAdvisors.attempts = [...spent, ...final.attempts];
    return withAdvisors;
  } catch (e) {
    if (!spare || args.signal?.aborted) throw e;
    return useSpare();
  }
}

/** asks every model at once; after the first good answer the others get a limited time */
import { plainHistory } from "./history.js";

const ROLES = [
  "Solve the task completely. If it involves code, return working code.",
  "Look for edge cases, bugs and things that could break existing behavior, then give your solution.",
  "Find the simplest solution that fully works.",
];

export async function askAdvisors(app, args, models, run, waitMs) {
  const stop = new AbortController();
  const signal = args.signal ? AbortSignal.any([args.signal, stop.signal]) : stop.signal;
  const { tools, tool_choice, stream_options, ...base } = args.body;
  let timer;
  const jobs = models.map(async (model, i) => {
    const messages = [{ role: "system", content: ROLES[i] }, ...plainHistory(base.messages)];
    const r = await run(app, { ...args, signal, stream: false, body: { ...base, model, messages, stream: false } });
    const choice = JSON.parse(r.out.buf.toString("utf8")).choices?.[0];
    if (!choice?.message?.content) throw new Error("empty answer");
    timer ||= setTimeout(() => stop.abort(), waitMs);
    return { model, text: choice.message.content, complete: choice.finish_reason !== "length", result: r };
  });
  const done = await Promise.allSettled(jobs);
  clearTimeout(timer);
  return done.filter((d) => d.status === "fulfilled").map((d) => d.value);
}

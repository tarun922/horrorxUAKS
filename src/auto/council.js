/** Fugu-style orchestration: several models draft in parallel, one judge model writes the final answer */
import { lastUserText } from "./classify.js";
import { sumInto } from "../core/usage.js";

export async function council(app, args, targets, judge, run) {
  const drafts = await Promise.allSettled(
    targets.slice(0, 3).map((model) => run(app, { ...args, stream: false, body: { ...args.body, model, stream: false, stream_options: undefined } }))
  );
  const answers = [];
  const attempts = [];
  for (const d of drafts) {
    if (d.status !== "fulfilled") continue;
    attempts.push(...d.value.attempts);
    try {
      const text = JSON.parse(d.value.out.buf.toString("utf8")).choices?.[0]?.message?.content;
      if (text) answers.push(text);
    } catch {
      /* a draft that is not JSON is skipped */
    }
  }
  const body = { ...args.body, model: [judge, ...targets].filter(Boolean).join(",") };
  if (answers.length > 1) {
    const notes = answers.map((a, i) => `Draft ${i + 1}:\n${a}`).join("\n\n");
    body.messages = [
      ...args.body.messages,
      { role: "user", content: `Other models drafted answers to my request below. Check them, fix mistakes and write one final answer. Do not mention the drafts.\n\nRequest: ${lastUserText(args.body)}\n\n${notes}` },
    ];
  }
  let final;
  try {
    final = await run(app, { ...args, body });
  } catch (e) {
    // the judge failed: a finished draft is better than an error
    const spare = drafts.find((d) => d.status === "fulfilled");
    if (!spare || args.signal?.aborted) throw e;
    return { ...sumInto({ ...spare.value, out: { ...spare.value.out, wantsStream: !!args.stream } }, drafts.filter((d) => d !== spare && d.status === "fulfilled").map((d) => d.value)), attempts };
  }
  final.attempts = [...attempts, ...final.attempts];
  return sumInto(final, drafts.filter((d) => d.status === "fulfilled").map((d) => d.value));
}

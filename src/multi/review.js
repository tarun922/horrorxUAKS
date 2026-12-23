/** one more pair of eyes: a second model checks the answer and the lead repairs what it found */
import { textOf } from "../compat/util.js";
import { sumInto } from "../core/usage.js";

export async function review(app, args, first, reviewer, run, lead) {
  let final = first;
  const answer = JSON.parse(final.out.buf.toString("utf8")).choices[0].message.content;
  if (!answer) return final;
  const ask = [
    { role: "system", content: "Check the answer to the request for real bugs, wrong facts and missing parts. Reply with exactly OK if there are none, otherwise list them briefly." },
    { role: "user", content: `Request:\n${textOf(args.body.messages.at(-1).content)}\n\nAnswer:\n${answer}` },
  ];
  const r = await run(app, { ...args, stream: false, body: { model: reviewer, messages: ask, stream: false } });
  const notes = JSON.parse(r.out.buf.toString("utf8")).choices?.[0]?.message?.content?.trim();
  final = sumInto(final, [r]);
  final.attempts = [...final.attempts, ...r.attempts];
  if (!notes || /^ok\b/i.test(notes)) return final;
  const fixed = await lead([...args.body.messages, { role: "assistant", content: answer }, { role: "user", content: `A reviewer reported these points. Fix the ones that are correct and give the complete final answer:\n${notes}` }]);
  fixed.attempts = [...final.attempts, ...fixed.attempts];
  return sumInto(fixed, [final]);
}

/** turns benchmark results into a suggested uaks/auto setup. Nothing is saved until the user presses Save. */
const best = (rows, by) => rows.filter(by.keep).sort(by.cmp).map((r) => r.model);

export function suggest(cfg, results) {
  const good = results.filter((r) => r.correct >= 2);
  const byQuality = { keep: (r) => r.correct >= 1, cmp: (a, b) => b.correct - a.correct || a.ms - b.ms };
  const byCode = { keep: (r) => r.code, cmp: (a, b) => b.correct - a.correct || a.ms - b.ms };
  const bySpeed = { keep: (r) => r.correct >= 2, cmp: (a, b) => a.ms - b.ms };
  const next = structuredClone(cfg);
  for (const c of next.categories) {
    const ranked = best(results, c.name === "code" ? byCode : c.name === "quick" ? bySpeed : byQuality).slice(0, 5);
    if (ranked.length) c.targets = ranked;
  }
  const fast = best(good, bySpeed).slice(0, 3);
  if (fast.length) next.inline = { ...next.inline, models: fast };
  const judge = best(results, byQuality)[0];
  if (judge) next.judge = judge;
  next.smart = true;
  return next;
}

/** remembers how fast and how reliable each model has been lately */
const stats = new Map(); // app -> Map("provider/model" -> { ms, ok, fail })

const of = (app) => (stats.has(app) || stats.set(app, new Map()), stats.get(app));

export function record(app, attempts = []) {
  const m = of(app);
  for (const a of attempts) {
    // only trouble that is the model's or the provider's counts, not a bad request or a refused message
    if (!a.kind || a.skipped || !["ok", "server", "network", "ratelimit"].includes(a.kind)) continue;
    const k = `${a.provider}/${a.model}`;
    const s = m.get(k) || { ms: a.ms, ok: 0, fail: 0 };
    if (a.kind === "ok") (s.ok++, (s.ms = s.ms * 0.7 + a.ms * 0.3));
    else s.fail++;
    m.set(k, s);
  }
}

/** lower is better; models with no history sit in the middle so they still get tried */
const score = (s) => (s ? s.ms + (s.fail / Math.max(1, s.ok + s.fail)) * 8000 : 2500);

export function sortByHealth(app, targets) {
  const m = of(app);
  return [...targets].sort((a, b) => score(m.get(a)) - score(m.get(b)));
}

export const snapshot = (app) => Object.fromEntries([...of(app)].map(([k, s]) => [k, { ms: Math.round(s.ms), ok: s.ok, fail: s.fail }]));

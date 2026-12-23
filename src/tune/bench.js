/** a few quick questions per model, to rank them by whether they answer correctly and how fast */
const QUESTIONS = [
  { id: "math", ask: "What is 17*23? Reply with the number only.", pass: (t) => /\b391\b/.test(t) },
  { id: "code", ask: "Write a JavaScript function add(a, b) that returns the sum. Reply with code only.", pass: (t) => /(return\s+a\s*\+\s*b|=>\s*a\s*\+\s*b)/.test(t) },
  { id: "format", ask: 'Reply with exactly this JSON and nothing else: {"ok": true}', pass: (t) => { try { return JSON.parse(t.replace(/```(json)?/g, "").trim()).ok === true; } catch { return false; } } },
];

const median = (a) => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] ?? 0;

async function one(app, run, model, q, signal) {
  const t0 = Date.now();
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 25_000);
  try {
    const r = await run(app, { path: "/chat/completions", signal: signal ? AbortSignal.any([signal, stop.signal]) : stop.signal, stream: false, body: { model, messages: [{ role: "user", content: q.ask }], max_tokens: 120, temperature: 0, stream: false } });
    const text = JSON.parse(r.out.buf.toString("utf8")).choices?.[0]?.message?.content || "";
    return { ok: true, pass: q.pass(text), ms: Date.now() - t0 };
  } catch {
    return { ok: false, pass: false, ms: Date.now() - t0 };
  } finally {
    clearTimeout(timer);
  }
}

export async function bench(app, models, run, signal) {
  const results = [];
  const queue = [...new Set(models)].slice(0, 12);
  const worker = async () => {
    for (let m = queue.shift(); m && !signal?.aborted; m = queue.shift()) {
      const rows = [];
      for (const q of QUESTIONS) rows.push({ id: q.id, ...(await one(app, run, m, q, signal)) });
      results.push({ model: m, answered: rows.filter((r) => r.ok).length, correct: rows.filter((r) => r.pass).length, code: !!rows.find((r) => r.id === "code")?.pass, ms: median(rows.filter((r) => r.ok).map((r) => r.ms)) });
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  return results;
}

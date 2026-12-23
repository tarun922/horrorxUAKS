/** a risky tool call waits here until someone clicks Approve or Deny on the Safety page */
import { randomUUID } from "node:crypto";

const pending = new Map(); // app -> Map(id -> request)
const of = (app) => (pending.has(app) || pending.set(app, new Map()), pending.get(app));

const shown = (args) => {
  const s = JSON.stringify(args) ?? "";
  return s.length > 600 ? `${s.slice(0, 600)} … (${s.length - 600} more characters not shown)` : s;
};

export function ask(app, { tool, args, client }, waitMs = 60_000) {
  const q = of(app);
  if (q.size >= 30) return Promise.resolve(false); // a runaway agent cannot flood the page
  const id = randomUUID();
  return new Promise((resolve) => {
    const done = (allow) => (clearTimeout(timer), q.delete(id), resolve(allow));
    const timer = setTimeout(() => done(false), waitMs); // nobody answered: no
    q.set(id, { id, tool, client: client || "unknown", args: shown(args), at: Date.now(), done });
  });
}

export const list = (app) => [...of(app).values()].map(({ done: _d, ...r }) => r);

export function decide(app, id, allow) {
  const r = of(app).get(id);
  if (!r) return false;
  r.done(!!allow);
  return true;
}

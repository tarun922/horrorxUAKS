/** per client key, per day (UTC). Counters live in memory and start again when UAKS restarts. */
import { HttpError } from "../util.js";

const usage = new Map(); // app -> Map(label -> { day, requests, tokens })
const today = () => new Date().toISOString().slice(0, 10);

function row(app, label) {
  if (!usage.has(app)) usage.set(app, new Map());
  const m = usage.get(app);
  let u = m.get(label);
  if (!u || u.day !== today()) m.set(label, (u = { day: today(), requests: 0, tokens: 0 }));
  return u;
}

export function check(app, label) {
  const budgets = app.settings.safety?.budgets;
  const b = budgets && Object.hasOwn(budgets, label) ? budgets[label] : undefined;
  const u = row(app, label);
  if (b?.requests && u.requests >= b.requests) throw new HttpError(429, `This key reached its limit of ${b.requests} requests today.`, { type: "rate_limit_error", code: "budget_exceeded" });
  if (b?.tokens && u.tokens >= b.tokens) throw new HttpError(429, `This key reached its limit of ${b.tokens} tokens today.`, { type: "rate_limit_error", code: "budget_exceeded" });
  u.requests++; // reserved now, so requests started at the same moment are counted too
}

export function add(app, label, result) {
  const u = row(app, label);
  u.requests += Math.max(0, (result.attempts?.filter((a) => a.kind === "ok").length || 1) - 1); // a council costs several calls; the first is already counted
  u.tokens += result.out?.usage?.total || 0;
}

export const snapshot = (app) => Object.fromEntries([...(usage.get(app) || [])].filter(([, u]) => u.day === today()).map(([k, u]) => [k, { requests: u.requests, tokens: u.tokens }]));

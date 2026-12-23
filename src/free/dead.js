/** models a provider says are gone or no longer free are skipped for an hour */
const until = new WeakMap();
const GONE = /unavailable for free|no endpoints found|model\b.{0,80}(not found|does not exist|deprecated|decommissioned)/i;

export function markDead(app, target, out) {
  if (out.kind !== "client" || !GONE.test(out.message || "") || /tool/i.test(out.message)) return;
  if (!until.has(app)) until.set(app, new Map());
  until.get(app).set(`${target.provider}/${target.model}`, Date.now() + 3600_000);
}

export const isDead = (app, t) => (until.get(app)?.get(`${t.provider}/${t.model}`) || 0) > Date.now();

const noTools = new WeakMap();

/** this model refused a request with tools: describe them in text from now on (for an hour) */
export function markNoTools(app, target) {
  if (!noTools.has(app)) noTools.set(app, new Map());
  noTools.get(app).set(`${target.provider}/${target.model}`, Date.now() + 3600_000);
}

export const hasNoTools = (app, t) => (noTools.get(app)?.get(`${t.provider}/${t.model}`) || 0) > Date.now();

/** models a provider says are gone or no longer free are skipped for an hour */
const until = new WeakMap();
const GONE = /unavailable for free|no endpoints found|model\b.{0,80}(not found|does not exist|deprecated|decommissioned)/i;

export function markDead(app, target, out) {
  if (out.kind !== "client" || !GONE.test(out.message || "") || /tool/i.test(out.message)) return;
  if (!until.has(app)) until.set(app, new Map());
  until.get(app).set(`${target.provider}/${target.model}`, Date.now() + 3600_000);
}

export const isDead = (app, t) => (until.get(app)?.get(`${t.provider}/${t.model}`) || 0) > Date.now();

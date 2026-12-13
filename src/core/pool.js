import { parseDuration, clip, clamp } from "../util.js";

const MIN = 60_000;
const HOUR = 60 * MIN;

/** Reads "how long to wait" out of rate-limit response headers (several vendors, several formats). */
export function cooldownFromHeaders(headers, nowMs = Date.now()) {
  const get = (k) => (headers && typeof headers.get === "function" ? headers.get(k) : headers?.[k]);
  const ms = get("retry-after-ms");
  if (ms != null && /^\d+(\.\d+)?$/.test(String(ms))) return Math.round(Number(ms));
  const ra = parseDuration(get("retry-after"), nowMs);
  if (ra != null) return ra;
  for (const k of ["x-ratelimit-reset-requests", "x-ratelimit-reset-tokens", "x-ratelimit-reset"]) {
    const v = get(k);
    if (v == null) continue;
    if (/^\d+(\.\d+)?$/.test(String(v))) {
      const n = Number(v);
      if (n > 1e12) return Math.max(0, n - nowMs); // epoch milliseconds
      if (n > 1e9) return Math.max(0, n * 1000 - nowMs); // epoch seconds
      return Math.round(n * 1000);
    }
    const d = parseDuration(v, nowMs);
    if (d != null) return d;
  }
  return null;
}

/**
 * Tracks the health of every provider key (in memory, per process).
 *  - a 429 cools the key down for that model only; hitting 429 on three different models escalates to the whole key
 *  - a 401 disables the key for good (persisted through onDisable)
 *  - 5xx / timeouts cool the key briefly and, after repeated failures, open a short circuit breaker for the provider
 */
export class Pool {
  constructor({ getKeys, onDisable = null, now = Date.now }) {
    this.getKeys = getKeys;
    this.onDisable = onDisable;
    this.now = now;
    this.state = new Map();
    this.cursor = new Map();
    this.breakers = new Map();
  }
  _s(id) {
    let s = this.state.get(id);
    if (!s) {
      s = { cool: new Map(), fails: 0, m429: new Map(), uses: 0, ok: 0, errors: 0, lastUsedAt: 0, lastError: null, lastStatus: null };
      this.state.set(id, s);
    }
    return s;
  }
  coolingUntil(keyId, model) {
    const s = this.state.get(keyId);
    if (!s) return 0;
    const t = this.now();
    let until = 0;
    for (const k of ["*", model]) {
      const u = s.cool.get(k);
      if (u && u > t) until = Math.max(until, u);
    }
    return until;
  }
  /** usable keys for (provider, model) in the order they should be tried */
  pick(providerId, model, strategy = "round-robin") {
    const usable = this.getKeys(providerId).filter((k) => k.enabled !== false && !this.coolingUntil(k.id, model));
    if (usable.length < 2) return usable;
    if (strategy === "priority") return usable;
    if (strategy === "random") return [...usable].sort(() => Math.random() - 0.5);
    if (strategy === "least-used") return [...usable].sort((a, b) => this._s(a.id).lastUsedAt - this._s(b.id).lastUsedAt);
    const c = this.cursor.get(providerId) || 0;
    this.cursor.set(providerId, c + 1);
    const start = c % usable.length;
    return [...usable.slice(start), ...usable.slice(0, start)];
  }
  ok(keyId) {
    const s = this._s(keyId);
    s.fails = 0;
    s.uses++;
    s.ok++;
    s.lastUsedAt = this.now();
    s.lastError = null;
    s.lastStatus = 200;
  }
  /** the provider answered but refused the text: counts as a use, blames neither the key nor the provider */
  neutral(keyId) {
    const s = this._s(keyId);
    s.uses++;
    s.lastUsedAt = this.now();
  }
  fail(keyId, model, providerId, o) {
    const s = this._s(keyId);
    const t = this.now();
    s.uses++;
    s.errors++;
    s.lastUsedAt = t;
    s.lastStatus = o.status || null;
    s.lastError = clip(o.message || o.kind, 200);
    switch (o.kind) {
      case "ratelimit": {
        s.fails++;
        const dur = clamp(o.retryAfterMs ?? (o.daily ? 30 * MIN : Math.min(15_000 * 2 ** (s.fails - 1), 15 * MIN)), 1000, 6 * HOUR);
        s.cool.set(model, t + dur);
        s.m429.set(model, t);
        for (const [m, at] of s.m429) if (at < t - 2 * MIN) s.m429.delete(m);
        if (s.m429.size >= 3) s.cool.set("*", t + dur);
        break;
      }
      case "auth":
        this.onDisable?.(keyId, `Rejected by the provider (HTTP ${o.status}). The key looks invalid or revoked.`);
        break;
      case "quota":
        s.cool.set("*", t + HOUR);
        break;
      case "forbidden":
        s.cool.set(model, t + 10 * MIN);
        break;
      case "server":
      case "network": {
        s.fails++;
        s.cool.set(model, t + Math.min(2000 * 2 ** (s.fails - 1), 60_000));
        this.providerFail(providerId);
        break;
      }
      default:
        break; // "client": the request was bad, not the key
    }
  }
  providerFail(pid) {
    const b = this.breakers.get(pid) || { n: 0, openUntil: 0 };
    b.n++;
    if (b.n >= 3) b.openUntil = this.now() + Math.min(15_000 * 2 ** (b.n - 3), 5 * MIN);
    this.breakers.set(pid, b);
  }
  providerOk(pid) {
    this.breakers.delete(pid);
  }
  breakerOpen(pid) {
    const b = this.breakers.get(pid);
    return !!b && b.openUntil > this.now();
  }
  /** shortest wait (ms) until any enabled key of the provider may be used for the model again; 0 when one is usable now */
  soonest(providerId, model) {
    const keys = this.getKeys(providerId).filter((k) => k.enabled !== false);
    if (!keys.length) return 0;
    const t = this.now();
    let best = Infinity;
    for (const k of keys) best = Math.min(best, Math.max(0, this.coolingUntil(k.id, model) - t));
    return Number.isFinite(best) ? best : 0;
  }
  info(keyId) {
    const s = this.state.get(keyId);
    const t = this.now();
    const cooling = [];
    if (s)
      for (const [m, until] of s.cool) if (until > t) cooling.push({ model: m, until });
    return {
      cooling,
      coolingUntil: cooling.reduce((a, c) => Math.max(a, c.until), 0),
      uses: s?.uses || 0,
      ok: s?.ok || 0,
      errors: s?.errors || 0,
      lastUsedAt: s?.lastUsedAt || 0,
      lastError: s?.lastError || null,
      lastStatus: s?.lastStatus || null,
    };
  }
}

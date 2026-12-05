/** Recent-request log, counters and a per-second activity series (drives the pulse line in the UI). */
export class Stats {
  constructor(max = 500) {
    this.max = max;
    this.recent = [];
    this.total = { requests: 0, ok: 0, failed: 0 };
    this.buckets = new Map();
    this.startedAt = Date.now();
  }
  record(entry) {
    const e = { t: Date.now(), ...entry };
    this.recent.push(e);
    if (this.recent.length > this.max) this.recent.shift();
    this.total.requests++;
    if (e.status >= 200 && e.status < 400) this.total.ok++;
    else this.total.failed++;
    const sec = Math.floor(e.t / 1000);
    const b = this.buckets.get(sec) || { n: 0, err: 0 };
    b.n++;
    if (!(e.status >= 200 && e.status < 400)) b.err++;
    this.buckets.set(sec, b);
    for (const k of this.buckets.keys()) if (k < sec - 400) this.buckets.delete(k);
    return e;
  }
  series(seconds = 90) {
    const end = Math.floor(Date.now() / 1000);
    const out = [];
    for (let s = end - seconds + 1; s <= end; s++) out.push(this.buckets.get(s) || { n: 0, err: 0 });
    return out;
  }
  lastMinute() {
    const end = Math.floor(Date.now() / 1000);
    let n = 0;
    for (let s = end - 59; s <= end; s++) n += this.buckets.get(s)?.n || 0;
    return n;
  }
  list(limit = 100) {
    return this.recent.slice(-limit).reverse();
  }
}

/** Sliding-window requests-per-minute limiter, one window per client key. */
export class Limiter {
  constructor() {
    this.hits = new Map();
  }
  /** returns 0 when allowed, otherwise the milliseconds until a slot frees up */
  check(id, rpm, now = Date.now()) {
    if (!rpm) return 0;
    const arr = (this.hits.get(id) || []).filter((t) => t > now - 60_000);
    if (arr.length >= rpm) {
      this.hits.set(id, arr);
      return Math.max(1, arr[0] + 60_000 - now);
    }
    arr.push(now);
    this.hits.set(id, arr);
    return 0;
  }
}

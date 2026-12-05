import crypto from "node:crypto";

export const ID_RE = /^[a-z0-9][a-z0-9-]{0,31}$/;
export const ALIAS_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/;

export const rid = (bytes = 5) => crypto.randomBytes(bytes).toString("hex");
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

export const slug = (s) =>
  String(s).toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 32);

export class HttpError extends Error {
  constructor(status, message, { type = "invalid_request_error", code = null, headers = null, extra = null } = {}) {
    super(message);
    this.status = status;
    this.type = type;
    this.code = code;
    this.headers = headers;
    this.extra = extra;
  }
}

export const errorBody = (e) => ({
  error: { message: e.message, type: e.type || "api_error", code: e.code ?? null, ...(e.extra || {}) },
});

export function clip(s, n = 300) {
  s = String(s ?? "");
  return s.length > n ? s.slice(0, n) + "..." : s;
}

export function safeJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/** "30", "1.5", "250ms", "1m30.5s", "2h" or an HTTP date -> milliseconds (null when unknown) */
export function parseDuration(v, nowMs = Date.now()) {
  if (v == null) return null;
  const s = String(v).trim();
  if (!s) return null;
  if (/^\d+(\.\d+)?$/.test(s)) return Math.round(parseFloat(s) * 1000);
  const units = { ms: 1, s: 1000, m: 60000, h: 3600000, d: 86400000 };
  const re = /(\d+(?:\.\d+)?)(ms|s|m|h|d)/g;
  let m;
  let total = 0;
  let any = false;
  while ((m = re.exec(s))) {
    any = true;
    total += parseFloat(m[1]) * units[m[2]];
  }
  if (any) return Math.round(total);
  const d = Date.parse(s);
  return Number.isNaN(d) ? null : Math.max(0, d - nowMs);
}

export function globToRegExp(pattern) {
  const esc = String(pattern).replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
  return new RegExp(`^${esc}$`, "i");
}
export const matchesAny = (patterns, value) =>
  !patterns || !patterns.length || patterns.some((p) => globToRegExp(p).test(String(value)));

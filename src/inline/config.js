export const DEFAULT_INLINE = { models: [], race: 2, maxTokens: 64, timeoutMs: 3000, cache: true };

const num = (v, lo, hi, d) => Math.min(hi, Math.max(lo, Number(v) || d));

export const cleanInline = (i = {}) => ({
  models: (Array.isArray(i.models) ? i.models : []).map((s) => String(s).trim()).filter(Boolean).slice(0, 4),
  race: num(i.race, 1, 3, 2),
  maxTokens: num(i.maxTokens, 16, 256, 64),
  timeoutMs: num(i.timeoutMs, 800, 10000, 3000),
  cache: i.cache !== false,
});

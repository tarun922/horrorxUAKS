export const DEFAULT_MULTI = { models: [], lead: "", waitSeconds: 45, review: true };

export const cleanMulti = (m = {}) => ({
  models: (Array.isArray(m.models) ? m.models : []).map((s) => String(s).trim()).filter(Boolean).slice(0, 3),
  lead: String(m.lead || "").trim(),
  review: m.review !== false,
  waitSeconds: Math.min(300, Math.max(5, Number(m.waitSeconds) || 45)),
});

export const DEFAULT_SAFETY = { approve: "mcp", budgets: {}, access: {} };

const safeKey = (k) => k !== "__proto__" && k !== "constructor" && k !== "prototype";
const count = (v) => Math.max(0, Math.floor(Number(v) || 0));
const entries = (o) => Object.entries(o && typeof o === "object" ? o : {}).filter(([k]) => safeKey(k)).slice(0, 200);

/** approve: which tool calls wait for a click ("mcp", "all" or "none"); budgets and access are per client label */
export const cleanSafety = (s = {}) => ({
  approve: ["none", "mcp", "all"].includes(s.approve) ? s.approve : "mcp",
  budgets: Object.fromEntries(entries(s.budgets).map(([k, v]) => [k, { requests: count(v?.requests), tokens: count(v?.tokens) }])),
  access: Object.fromEntries(entries(s.access).filter(([, v]) => Array.isArray(v)).map(([k, v]) => [k, v.map(String).slice(0, 80)])),
});

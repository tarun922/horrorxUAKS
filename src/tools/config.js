export const DEFAULT_TOOLS = { enabled: true, inject: true, skills: true, builtin: {}, mcp: {} };

const flags = (o) => Object.fromEntries(Object.entries(o && typeof o === "object" ? o : {}).slice(0, 100).map(([k, v]) => [k, v !== false]));

export const cleanTools = (t = {}) => ({ enabled: t.enabled !== false, inject: t.inject !== false, skills: t.skills !== false, builtin: flags(t.builtin), mcp: flags(t.mcp) });

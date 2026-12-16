export const textOf = (c) => (Array.isArray(c) ? c.map((p) => p.text || "").join("\n") : String(c ?? ""));
export const uid = (p) => p + Math.random().toString(36).slice(2, 14);
export const sse = (event, data) => `event: ${event}\ndata: ${JSON.stringify({ type: event, ...data })}\n\n`;
export const fn = (name, description, parameters) => ({ type: "function", function: { name, description, parameters: parameters || { type: "object", properties: {} } } });
export const call = (id, name, args) => ({ id, type: "function", function: { name, arguments: args } });

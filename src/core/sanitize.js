/** makes requests from picky or odd clients safe for strict providers */
const SKIP = new Set(["$schema", "strict"]);

function schema(s) {
  if (!s || typeof s !== "object" || Array.isArray(s)) return { type: "object", properties: {} };
  const out = Object.fromEntries(Object.entries(s).filter(([k]) => !SKIP.has(k)));
  if (out.type === "object" && !out.properties) out.properties = {};
  return out.type ? out : { type: "object", properties: {}, ...out };
}

export function sanitize(payload) {
  const o = { ...payload };
  if (Array.isArray(o.messages)) o.messages = o.messages.map((m) => (m?.role === "developer" ? { ...m, role: "system" } : m));
  if (!Array.isArray(o.tools)) {
    delete o.tool_choice;
    return o;
  }
  const seen = new Set();
  o.tools = o.tools
    .filter((t) => t?.type === "function" && t.function?.name && !seen.has(t.function.name) && seen.add(t.function.name))
    .map((t) => ({ type: "function", function: { name: t.function.name, description: t.function.description || "", parameters: schema(t.function.parameters) } }));
  if (!o.tools.length) for (const k of ["tools", "tool_choice", "parallel_tool_calls"]) delete o[k];
  return o;
}

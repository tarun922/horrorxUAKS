/** the models and routes the dropdowns offer; "provider/model" or a route name */
export const catalog = { models: [] };
export const groupOf = (m) => (m.includes("/") ? m.slice(0, m.indexOf("/")) : "Routes");
export const labelOf = (m) => (m.includes("/") ? m.slice(m.indexOf("/") + 1) : m);

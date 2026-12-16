/** picks the category for a request from the last user message */
export function lastUserText(body) {
  const m = [...(body.messages || [])].reverse().find((x) => x.role === "user");
  const c = m?.content ?? body.prompt ?? "";
  return Array.isArray(c) ? c.map((p) => p.text || "").join(" ") : String(c);
}

const matches = (text, k) =>
  /^\w+$/.test(k) ? new RegExp(`\\b${k}\\b`, "i").test(text) : text.includes(k.toLowerCase());

export function classify(body, categories) {
  const text = lastUserText(body).toLowerCase();
  let best = null;
  let score = 0;
  for (const c of categories) {
    const n = c.keywords.filter((k) => matches(text, k)).length;
    if (n > score) [best, score] = [c, n];
  }
  return (
    best ||
    categories.find((c) => c.maxChars && text.length <= c.maxChars) ||
    categories.find((c) => c.name === "general") ||
    categories[0]
  );
}

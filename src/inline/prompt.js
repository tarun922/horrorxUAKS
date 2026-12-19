const SYSTEM = "You are an inline code completion engine. Reply with ONLY the text to insert at <CURSOR>: no explanation, no code fences. Never repeat text that is already before or after the cursor. Finish the current statement or block and stop.";

export const split = (body) => {
  const msg = body.messages?.at(-1)?.content;
  const text = typeof body.prompt === "string" ? body.prompt : Array.isArray(msg) ? msg.map((p) => p.text || "").join("") : String(msg || "");
  return { prefix: text.slice(-3000), suffix: String(body.suffix || "").slice(0, 1000) };
};

export function inlineMessages(body) {
  const { prefix, suffix } = split(body);
  if (body.prompt === undefined && body.messages?.length) return [{ role: "system", content: SYSTEM }, ...body.messages];
  return [{ role: "system", content: SYSTEM }, { role: "user", content: `${prefix}<CURSOR>${suffix}` }];
}

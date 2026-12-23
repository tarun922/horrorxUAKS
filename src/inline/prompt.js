const SYSTEM = "You are an inline code completion engine. Reply with ONLY the text to insert at <CURSOR>: no explanation, no code fences. Never repeat text that is already before or after the cursor. Finish the current statement or block and stop.";

// editors send strings, lists of strings or lists of parts, and sometimes junk
const textOf = (c) => (typeof c === "string" ? c : Array.isArray(c) ? c.map(textOf).join("") : typeof c?.text === "string" ? c.text : "");
const chat = (body) => (Array.isArray(body.messages) ? body.messages.filter((m) => m && typeof m === "object") : []);

export const split = (body) => {
  const text = body.prompt !== undefined ? textOf(body.prompt) : textOf(chat(body).at(-1)?.content);
  return { prefix: text.slice(-3000), suffix: textOf(body.suffix).slice(0, 1000) };
};

export function inlineMessages(body) {
  const { prefix, suffix } = split(body);
  if (body.prompt === undefined && chat(body).length) return [{ role: "system", content: SYSTEM }, ...chat(body)];
  return [{ role: "system", content: SYSTEM }, { role: "user", content: `${prefix}<CURSOR>${suffix}` }];
}

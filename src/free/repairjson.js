/** weak models often send almost-valid JSON for tool arguments: fences, trailing commas, a missing brace */
export function repairJson(text) {
  const tryParse = (s) => {
    try {
      JSON.parse(s);
      return s;
    } catch {
      return null;
    }
  };
  const s = String(text ?? "").trim();
  if (!s) return "{}";
  if (tryParse(s)) return s;
  let t = s.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  const start = t.search(/[{[]/);
  if (start < 0) return null;
  t = t.slice(start).replace(/,\s*([}\]])/g, "$1");
  const ok = tryParse(t);
  if (ok) return ok;
  // close what was left open, in the right order
  const stack = [];
  let inStr = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (inStr) (c === "\\" ? i++ : c === '"' && (inStr = false));
    else if (c === '"') inStr = true;
    else if (c === "{" || c === "[") stack.push(c === "{" ? "}" : "]");
    else if (c === "}" || c === "]") stack.pop();
  }
  return tryParse((inStr ? t + '"' : t).replace(/,\s*$/, "") + stack.reverse().join(""));
}

/** repairs tool call arguments in a finished chat completion body */
export function fixToolArgs(buf) {
  try {
    const j = JSON.parse(buf.toString("utf8"));
    let changed = false;
    for (const t of j.choices?.[0]?.message?.tool_calls || []) {
      const fixed = repairJson(t.function?.arguments);
      if (fixed !== null && fixed !== t.function.arguments) ((t.function.arguments = fixed), (changed = true));
    }
    return changed ? Buffer.from(JSON.stringify(j)) : buf;
  } catch {
    return buf;
  }
}

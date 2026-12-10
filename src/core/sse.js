// Turns a finished (non-streaming) completion into the event stream a streaming client expects.
// Used when a client asks for stream:true but the provider answers with a plain JSON completion.

/** splits text into small pieces at whitespace so the client sees a stream of tokens, not one block */
export function pieces(text, max = 48) {
  const out = [];
  let rest = String(text);
  while (rest.length > max) {
    let cut = rest.lastIndexOf(" ", max - 1);
    if (cut < max / 2) cut = max;
    else cut += 1; // keep the space with the word before it
    out.push(rest.slice(0, cut));
    rest = rest.slice(cut);
  }
  if (rest) out.push(rest);
  return out;
}

const textOf = (content) =>
  typeof content === "string" ? content : Array.isArray(content) ? content.map((p) => (typeof p === "string" ? p : p?.text || "")).join("") : "";

/** chat.completion -> array of chat.completion.chunk objects */
export function completionToChunks(c, { includeUsage = false } = {}) {
  const base = { id: c.id || "chatcmpl-uaks", object: "chat.completion.chunk", created: c.created || Math.floor(Date.now() / 1000), model: c.model };
  if (c.system_fingerprint) base.system_fingerprint = c.system_fingerprint;
  const out = [];
  for (const ch of Array.isArray(c.choices) ? c.choices : []) {
    const index = ch.index ?? 0;
    const msg = ch.message || {};
    const push = (delta, finish = null) => out.push({ ...base, choices: [{ index, delta, finish_reason: finish }] });
    push({ role: msg.role || "assistant" });
    if (msg.reasoning_content) for (const p of pieces(msg.reasoning_content)) push({ reasoning_content: p });
    const text = textOf(msg.content);
    if (text) for (const p of pieces(text)) push({ content: p });
    if (Array.isArray(msg.tool_calls)) {
      msg.tool_calls.forEach((tc, i) => push({ tool_calls: [{ index: i, id: tc.id, type: tc.type || "function", function: { name: tc.function?.name, arguments: tc.function?.arguments ?? "" } }] }));
    }
    push({}, ch.finish_reason ?? (msg.tool_calls?.length ? "tool_calls" : "stop"));
  }
  if (includeUsage && c.usage) out.push({ ...base, choices: [], usage: c.usage });
  return out;
}

/** legacy text_completion -> chunks */
export function textCompletionToChunks(c, { includeUsage = false } = {}) {
  const base = { id: c.id || "cmpl-uaks", object: "text_completion", created: c.created || Math.floor(Date.now() / 1000), model: c.model };
  const out = [];
  for (const ch of Array.isArray(c.choices) ? c.choices : []) {
    const index = ch.index ?? 0;
    for (const p of pieces(ch.text || "")) out.push({ ...base, choices: [{ index, text: p, finish_reason: null }] });
    out.push({ ...base, choices: [{ index, text: "", finish_reason: ch.finish_reason ?? "stop" }] });
  }
  if (includeUsage && c.usage) out.push({ ...base, choices: [], usage: c.usage });
  return out;
}

/** returns the SSE text for a JSON completion, or null when the body is not a completion we can convert */
export function toSse(buf, { path, includeUsage = false }) {
  let c;
  try {
    c = JSON.parse(Buffer.isBuffer(buf) ? buf.toString("utf8") : String(buf));
  } catch {
    return null;
  }
  if (!c || !Array.isArray(c.choices)) return null;
  const chunks = path.endsWith("/chat/completions") ? completionToChunks(c, { includeUsage }) : path.endsWith("/completions") ? textCompletionToChunks(c, { includeUsage }) : null;
  if (!chunks) return null;
  return chunks.map((x) => `data: ${JSON.stringify(x)}\n\n`).join("") + "data: [DONE]\n\n";
}

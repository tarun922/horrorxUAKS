/** Anthropic Messages request -> Chat Completions request */
import { textOf, fn, call } from "./util.js";

const part = (b) =>
  b.type === "image" ? { type: "image_url", image_url: { url: b.source.url || `data:${b.source.media_type};base64,${b.source.data}` } } : { type: "text", text: b.text || "" };

export function fromAnthropic(b) {
  const messages = b.system ? [{ role: "system", content: textOf(b.system) }] : [];
  for (const m of b.messages || []) {
    if (!Array.isArray(m.content)) {
      messages.push({ role: m.role, content: m.content });
      continue;
    }
    const plain = m.content.filter((x) => x.type === "text" || x.type === "image");
    if (m.role === "assistant") {
      const calls = m.content.filter((x) => x.type === "tool_use").map((x) => call(x.id, x.name, JSON.stringify(x.input || {})));
      messages.push({ role: "assistant", content: textOf(plain) || null, ...(calls.length && { tool_calls: calls }) });
    } else {
      // tool results must directly follow the assistant turn that asked for them
      for (const x of m.content) if (x.type === "tool_result") messages.push({ role: "tool", tool_call_id: x.tool_use_id, content: textOf(x.content) });
      if (plain.length) messages.push({ role: "user", content: plain.map(part) });
    }
  }
  const tools = (b.tools || []).filter((t) => t.input_schema).map((t) => fn(t.name, t.description, t.input_schema));
  const c = b.tool_choice?.type;
  return {
    model: b.model, messages, max_tokens: b.max_tokens, temperature: b.temperature, top_p: b.top_p, stop: b.stop_sequences,
    ...(tools.length && { tools, tool_choice: c === "any" ? "required" : c === "tool" ? { type: "function", function: { name: b.tool_choice.name } } : c === "none" ? "none" : "auto" }),
  };
}

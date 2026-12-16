/** OpenAI Responses request (Codex CLI and others) -> Chat Completions request */
import { textOf, fn, call } from "./util.js";

export function fromResponses(b) {
  const messages = b.instructions ? [{ role: "system", content: b.instructions }] : [];
  const items = typeof b.input === "string" ? [{ role: "user", content: b.input }] : b.input || [];
  for (const i of items) {
    if (i.type === "function_call" || i.type === "custom_tool_call") {
      const c = call(i.call_id, i.name, i.arguments ?? JSON.stringify({ input: i.input }));
      const last = messages.at(-1);
      if (last?.role === "assistant") (last.tool_calls ||= []).push(c);
      else messages.push({ role: "assistant", content: null, tool_calls: [c] });
    } else if (i.type === "function_call_output" || i.type === "custom_tool_call_output") {
      messages.push({ role: "tool", tool_call_id: i.call_id, content: typeof i.output === "string" ? i.output : textOf(i.output) });
    } else if (i.role) {
      messages.push({ role: i.role === "developer" ? "system" : i.role, content: textOf(i.content) });
    }
  }
  const custom = new Set();
  const tools = [];
  for (const t of b.tools || []) {
    if (t.type === "function") tools.push(fn(t.name, t.description, t.parameters));
    if (t.type === "custom") {
      custom.add(t.name);
      tools.push(fn(t.name, t.description, { type: "object", properties: { input: { type: "string" } }, required: ["input"] }));
    }
  }
  const chat = { model: b.model, messages, max_tokens: b.max_output_tokens, temperature: b.temperature, top_p: b.top_p, ...(tools.length && { tools, tool_choice: typeof b.tool_choice === "string" ? b.tool_choice : "auto" }) };
  return { chat, custom };
}

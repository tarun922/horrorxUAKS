/** Chat Completions answer -> OpenAI Responses object */
import { uid } from "./util.js";

const inputOf = (s) => {
  try {
    return JSON.parse(s).input ?? s;
  } catch {
    return s;
  }
};

export function toResponses(chat, model, custom = new Set()) {
  const m = chat.choices?.[0]?.message || {};
  const output = m.content ? [{ type: "message", id: uid("msg_"), role: "assistant", status: "completed", content: [{ type: "output_text", text: m.content, annotations: (m.cites || []).map((c) => ({ type: "url_citation", url: c.url, title: c.title, start_index: m.content.length, end_index: m.content.length })) }] }] : [];
  for (const t of m.tool_calls || []) {
    const { name, arguments: args } = t.function;
    const base = { id: uid("fc_"), call_id: t.id || uid("call_"), name, status: "completed" };
    output.push(custom.has(name) ? { ...base, type: "custom_tool_call", input: inputOf(args) } : { ...base, type: "function_call", arguments: args });
  }
  const u = chat.usage || {};
  return {
    id: uid("resp_"), object: "response", created_at: Math.floor(Date.now() / 1000), status: "completed", model, output,
    usage: { input_tokens: u.prompt_tokens || 0, output_tokens: u.completion_tokens || 0, total_tokens: u.total_tokens || 0 },
  };
}

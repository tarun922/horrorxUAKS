/** Chat Completions answer -> Anthropic message */
import { uid } from "./util.js";

const parse = (s) => {
  try {
    return JSON.parse(s || "{}");
  } catch {
    return {};
  }
};

export function toAnthropic(chat, model) {
  const c = chat.choices?.[0] || {};
  const content = c.message?.content ? [{ type: "text", text: c.message.content }] : [];
  for (const t of c.message?.tool_calls || []) content.push({ type: "tool_use", id: t.id || uid("toolu_"), name: t.function.name, input: parse(t.function.arguments) });
  const stop = content.some((x) => x.type === "tool_use") ? "tool_use" : c.finish_reason === "length" ? "max_tokens" : "end_turn";
  return {
    id: uid("msg_"), type: "message", role: "assistant", model, content, stop_reason: stop, stop_sequence: null,
    usage: { input_tokens: chat.usage?.prompt_tokens || 0, output_tokens: chat.usage?.completion_tokens || 0 },
  };
}

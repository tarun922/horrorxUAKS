/** lets any client use a provider that only speaks the Anthropic Messages API */
import { textOf, call } from "../compat/util.js";
import { cite } from "./anthropic-stream.js";

export const isAnthropicNative = (url) => /api\.anthropic\.com|\/anthropic(\/v1)?\/?$/.test(url || "");
export const messagesUrl = (base) => base.replace(/\/$/, "").replace(/\/anthropic$/, "/anthropic/v1") + "/messages";

const block = (p) => {
  if (p.type !== "image_url") return { type: "text", text: p.text || "" };
  const url = p.image_url.url;
  const d = url.match(/^data:([^;]+);base64,(.*)$/);
  return { type: "image", source: d ? { type: "base64", media_type: d[1], data: d[2] } : { type: "url", url } };
};
const blocks = (c) => (Array.isArray(c) ? c.map(block) : c ? [{ type: "text", text: c }] : []).filter((b) => b.type !== "text" || b.text);
const parse = (s) => {
  try {
    return JSON.parse(s || "{}");
  } catch {
    return {};
  }
};

export function toMessages(chat) {
  const system = [];
  const messages = [];
  for (const m of chat.messages || []) {
    if (m.role === "system" || m.role === "developer") {
      system.push(textOf(m.content));
      continue;
    }
    const role = m.role === "assistant" ? "assistant" : "user";
    const content =
      m.role === "tool"
        ? [{ type: "tool_result", tool_use_id: m.tool_call_id, content: textOf(m.content) }]
        : [...blocks(m.content), ...(m.tool_calls || []).map((t) => ({ type: "tool_use", id: t.id, name: t.function.name, input: parse(t.function.arguments) }))];
    if (!content.length) continue;
    const last = messages.at(-1);
    if (last?.role === role) last.content.push(...content);
    else messages.push({ role, content });
  }
  const tools = (chat.tools || []).filter((t) => t.function).map((t) => ({ name: t.function.name, description: t.function.description, input_schema: t.function.parameters || { type: "object" } }));
  if (chat.uaks_web) tools.push({ type: "web_search_20250305", name: "web_search" });
  const c = chat.tool_choice;
  return {
    model: chat.model, messages, max_tokens: chat.max_tokens || chat.max_completion_tokens || 8192,
    ...(system.length && { system: system.join("\n\n") }),
    stream: chat.stream || undefined,
    temperature: chat.temperature, top_p: chat.top_p,
    stop_sequences: chat.stop ? [].concat(chat.stop) : undefined,
    ...(tools.length && { tools }),
    ...(tools.length && c && { tool_choice: c === "required" ? { type: "any" } : c === "none" ? { type: "none" } : c.function ? { type: "tool", name: c.function.name } : { type: "auto" } }),
  };
}

export function fromMessage(msg) {
  const parts = msg.content || [];
  const calls = parts.filter((b) => b.type === "tool_use").map((b) => call(b.id, b.name, JSON.stringify(b.input)));
  const u = msg.usage || {};
  const annotations = parts.flatMap((b) => b.citations || []).filter((c) => c.url).map(cite);
  return {
    id: msg.id, object: "chat.completion", created: Math.floor(Date.now() / 1000), model: msg.model,
    choices: [{ index: 0, message: { role: "assistant", content: parts.filter((b) => b.type === "text").map((b) => b.text).join("") || null, ...(calls.length && { tool_calls: calls }), ...(annotations.length && { annotations }) }, finish_reason: calls.length ? "tool_calls" : msg.stop_reason === "max_tokens" ? "length" : "stop" }],
    usage: { prompt_tokens: u.input_tokens || 0, completion_tokens: u.output_tokens || 0, total_tokens: (u.input_tokens || 0) + (u.output_tokens || 0) },
  };
}

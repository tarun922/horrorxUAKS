/** advisors get the conversation as plain text, so tool history cannot break their request */
import { textOf } from "../compat/util.js";

export function plainHistory(messages = []) {
  return messages.map((m) => {
    if (m.role === "tool") return { role: "user", content: `Tool result:\n${textOf(m.content)}` };
    if (!m.tool_calls) return m;
    const used = m.tool_calls.map((t) => `${t.function.name} ${t.function.arguments}`).join("\n");
    return { role: "assistant", content: `${textOf(m.content)}\nCalled tools:\n${used}` };
  });
}

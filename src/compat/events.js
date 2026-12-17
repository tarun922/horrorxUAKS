import { uid } from "./util.js";

const sources = (list) => (list || []).filter((a) => a.url_citation).map((a) => a.url_citation);

/** turns an upstream answer (live stream or finished JSON) into {text} | {tool} | {end} events */
export async function* events(out) {
  let finish = "stop";
  let usage = null;
  if (!out.stream) {
    const j = JSON.parse(out.buf.toString("utf8"));
    const c = j.choices?.[0] || {};
    if (c.message?.content) yield { text: c.message.content };
    if (c.message?.annotations) yield { cite: sources(c.message.annotations) };
    for (const [i, t] of (c.message?.tool_calls || []).entries()) yield { tool: { index: i, id: t.id, name: t.function.name, args: t.function.arguments } };
    yield { end: { finish: c.finish_reason || finish, usage: j.usage } };
    return;
  }
  const dec = new TextDecoder();
  let buf = "";
  let chunk = out.first;
  let complete = false;
  for (;;) {
    buf += dec.decode(chunk, { stream: true });
    const lines = buf.split("\n");
    buf = lines.pop();
    for (const line of lines) {
      const data = line.startsWith("data:") ? line.slice(5).trim() : "";
      if (data === "[DONE]") complete = true;
      if (!data || data === "[DONE]") continue;
      let j;
      try {
        j = JSON.parse(data);
      } catch {
        continue;
      }
      if (j.error) throw new Error(j.error.message || "upstream stream error");
      usage = j.usage || usage;
      const c = j.choices?.[0];
      if (!c) continue;
      if (c.delta?.content) yield { text: c.delta.content };
      if (c.delta?.annotations) yield { cite: sources(c.delta.annotations) };
      for (const t of c.delta?.tool_calls || []) yield { tool: { index: t.index ?? 0, id: t.id, name: t.function?.name, args: t.function?.arguments || "" } };
      if (c.finish_reason) complete = true;
      finish = c.finish_reason || finish;
    }
    const next = await out.reader.read();
    if (next.done) break;
    chunk = next.value;
  }
  if (!complete) throw new Error("The provider stream ended before the answer was finished.");
  yield { end: { finish, usage } };
}

/** collects events into one Chat Completions object */
export function collector() {
  let text = "";
  const tools = [];
  const cites = new Map();
  return {
    add(e) {
      if (e.text) text += e.text;
      for (const c of e.cite || []) cites.set(c.url, c);
      if (e.tool) {
        const t = (tools[e.tool.index] ||= { id: e.tool.id, function: { name: "", arguments: "" } });
        t.id ||= e.tool.id || uid("call_");
        e.tool.id = t.id;
        t.function.name ||= e.tool.name || "";
        t.function.arguments += e.tool.args || "";
      }
    },
    cites: () => [...cites.values()],
    chat: (end) => ({ choices: [{ message: { content: text, tool_calls: tools.filter(Boolean), cites: [...cites.values()] }, finish_reason: end.finish }], usage: end.usage }),
  };
}

/** Gemini generateContent <-> Chat Completions */
import { textOf, fn, call, uid } from "./util.js";

const schema = (s) => {
  if (Array.isArray(s)) return s.map(schema);
  if (!s || typeof s !== "object") return s;
  return Object.fromEntries(Object.entries(s).map(([k, v]) => [k, k === "type" && typeof v === "string" ? v.toLowerCase() : schema(v)]));
};

export function fromGemini(b, model) {
  const system = b.systemInstruction || b.system_instruction;
  const messages = system ? [{ role: "system", content: textOf(system.parts) }] : [];
  const pending = [];
  for (const c of b.contents || []) {
    const parts = [];
    const calls = [];
    for (const p of c.parts || []) {
      if (p.text && !p.thought) parts.push({ type: "text", text: p.text });
      if (p.inlineData) parts.push({ type: "image_url", image_url: { url: `data:${p.inlineData.mimeType};base64,${p.inlineData.data}` } });
      if (p.functionCall) {
        const id = p.functionCall.id || uid("call_");
        pending.push({ id, name: p.functionCall.name });
        calls.push(call(id, p.functionCall.name, JSON.stringify(p.functionCall.args || {})));
      }
      if (p.functionResponse) {
        const i = pending.findIndex((x) => x.name === p.functionResponse.name);
        const id = p.functionResponse.id || pending.splice(Math.max(i, 0), 1)[0]?.id;
        messages.push({ role: "tool", tool_call_id: id, content: JSON.stringify(p.functionResponse.response) });
      }
    }
    if (c.role === "model") messages.push({ role: "assistant", content: textOf(parts) || null, ...(calls.length && { tool_calls: calls }) });
    else if (parts.length) messages.push({ role: "user", content: parts });
  }
  const tools = (b.tools || []).flatMap((t) => t.functionDeclarations || []).map((f) => fn(f.name, f.description, schema(f.parametersJsonSchema || f.parameters)));
  const g = b.generationConfig || {};
  return { model, messages, temperature: g.temperature, top_p: g.topP, max_tokens: g.maxOutputTokens, stop: g.stopSequences, ...(tools.length && { tools }) };
}

const wrap = (parts, extra) => ({ candidates: [{ index: 0, content: { role: "model", parts }, ...extra }] });
const args = (s) => {
  try {
    return JSON.parse(s || "{}");
  } catch {
    return {};
  }
};

export function toGemini(chat) {
  const m = chat.choices[0].message;
  const parts = m.content ? [{ text: m.content }] : [];
  for (const t of m.tool_calls || []) parts.push({ functionCall: { id: t.id, name: t.function.name, args: args(t.function.arguments) } });
  const u = chat.usage || {};
  return {
    ...wrap(parts, { finishReason: chat.choices[0].finish_reason === "length" ? "MAX_TOKENS" : "STOP", ...(m.cites?.length && { groundingMetadata: { groundingChunks: m.cites.map((c) => ({ web: { uri: c.url, title: c.title } })) } }) }),
    usageMetadata: { promptTokenCount: u.prompt_tokens || 0, candidatesTokenCount: u.completion_tokens || 0, totalTokenCount: u.total_tokens || 0 },
  };
}

export function geminiStream(res) {
  const send = (o) => res.write(`data: ${JSON.stringify(o)}\n\n`);
  return {
    add: (e) => e.text && send(wrap([{ text: e.text }])),
    end(full) {
      const c = full.candidates[0];
      c.content.parts = c.content.parts.filter((p) => !p.text);
      send(full);
      res.end();
    },
  };
}

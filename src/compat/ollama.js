/** the parts of the Ollama API that editors use: /api/tags, /api/show, /api/chat, /api/generate */
import { HttpError, clip } from "../util.js";
import { readJson, sendJson } from "../http.js";
import { dispatch } from "../core/router.js";
import { inlineMessages } from "../inline/prompt.js";
import { events } from "./events.js";
import { listModels } from "../server.js";

export const isOllama = (p) => p.startsWith("/api/") && ["tags", "version", "show", "ps", "chat", "generate"].includes(p.slice(5));
const parse = (s) => {
  try {
    return JSON.parse(s || "{}");
  } catch {
    return {};
  }
};

function toChat(b) {
  const o = b.options || {};
  const base = { model: b.model, temperature: o.temperature, top_p: o.top_p, max_tokens: o.num_predict > 0 ? o.num_predict : undefined, stop: o.stop };
  if (!Array.isArray(b.messages)) {
    const messages = b.suffix ? inlineMessages({ prompt: b.prompt, suffix: b.suffix }) : [...(b.system ? [{ role: "system", content: b.system }] : []), { role: "user", content: String(b.prompt || "") }];
    return { ...base, messages };
  }
  let last = [];
  const messages = b.messages.filter((m) => m && typeof m === "object").map((m) => {
    if (m.role === "assistant" && Array.isArray(m.tool_calls)) {
      last = m.tool_calls.filter((t) => t?.function).map((t, i) => ({ id: `call_${i}_${t.function.name}`, type: "function", function: { name: t.function.name, arguments: JSON.stringify(t.function.arguments || {}) } }));
      return { role: "assistant", content: m.content || null, tool_calls: last };
    }
    if (m.role === "tool") return { role: "tool", tool_call_id: last.find((c) => c.function.name === m.tool_name)?.id || "call_0", content: m.content };
    return { role: m.role, content: m.content };
  });
  return { ...base, messages, ...(b.tools?.length && { tools: b.tools }) };
}

export async function handleOllama(app, req, res, p, cors) {
  const client = app.authenticate(req);
  const name = p.slice(5);
  if (name === "version") return sendJson(res, 200, { version: "0.6.0" }, cors);
  if (name === "ps") return sendJson(res, 200, { models: [] }, cors);
  if (name === "tags") {
    const models = listModels(app).data.map((m) => ({ name: m.id, model: m.id, modified_at: new Date().toISOString(), size: 0, details: { format: "gguf", family: "uaks" } }));
    return sendJson(res, 200, { models }, cors);
  }
  const b = await readJson(req, app.config.maxBodyBytes);
  if (!b || typeof b !== "object" || Array.isArray(b)) throw new HttpError(400, "The request body must be a JSON object.");
  if (name === "show") return sendJson(res, 200, { capabilities: ["completion", "tools", "insert"], details: { family: "uaks" }, model_info: { "general.architecture": "uaks", "uaks.context_length": 128000 } }, cors);

  const chat = name === "chat";
  if (chat && !Array.isArray(b.messages)) throw new HttpError(400, "`messages` must be a list.");
  const stream = b.stream !== false; // Ollama streams unless told not to
  const ac = new AbortController();
  res.on("close", () => !res.writableEnded && ac.abort());
  const t0 = Date.now();
  const stamp = () => new Date().toISOString();
  const line = (extra) => JSON.stringify({ model: b.model, created_at: stamp(), ...extra }) + "\n";
  try {
    const r = await dispatch(app, { path: "/chat/completions", body: { ...toChat(b), stream }, signal: ac.signal, stream, allowed: client.models, client: client.label });
    if (stream) res.writeHead(200, { ...cors, "content-type": "application/x-ndjson" });
    let text = "";
    const calls = [];
    let end;
    for await (const e of events(r.out)) {
      if (e.end) end = e.end;
      if (e.text) {
        text += e.text;
        if (stream) res.write(line(chat ? { message: { role: "assistant", content: e.text }, done: false } : { response: e.text, done: false }));
      }
      if (e.tool) (calls[e.tool.index] ||= { name: "", args: "" }), (calls[e.tool.index].name ||= e.tool.name), (calls[e.tool.index].args += e.tool.args || "");
    }
    const tools = calls.filter(Boolean).map((c) => ({ function: { name: c.name, arguments: parse(c.args) } }));
    const u = end?.usage || {};
    const done = { done: true, done_reason: "stop", total_duration: (Date.now() - t0) * 1e6, prompt_eval_count: u.prompt_tokens || 0, eval_count: u.completion_tokens || 0 };
    app.stats.record({ client: client.label, route: clip(b.model, 80), provider: r.provider.id, model: r.target.model, status: 200, ms: Date.now() - t0, stream, agent: "ollama-api" });
    const last = chat ? { message: { role: "assistant", content: stream ? "" : text, ...(tools.length && { tool_calls: tools }) } } : { response: stream ? "" : text };
    if (stream) res.end(line({ ...last, ...done }));
    else sendJson(res, 200, { model: b.model, created_at: stamp(), ...last, ...done }, cors);
  } catch (e) {
    if (res.headersSent) return res.end(line({ error: e.message }));
    throw e;
  }
}

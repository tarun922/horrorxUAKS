import { HttpError, matchesAny, clip } from "../util.js";
import { readJson, sendJson } from "../http.js";
import { dispatch, uaksHeaders, attemptDetail } from "../core/router.js";
import { fromAnthropic } from "./anthropic-in.js";
import { toAnthropic } from "./anthropic-out.js";
import { fromResponses } from "./responses-in.js";
import { toResponses } from "./responses-out.js";
import { mapModel } from "./model.js";
import { sse } from "./util.js";
import { events, collector } from "./events.js";
import { anthropicStream } from "./anthropic-stream.js";
import { responsesStream } from "./responses-stream.js";
import { fromGemini, toGemini, geminiStream } from "./gemini.js";
import { detectApp } from "./profile.js";
import { wantsWeb } from "./web.js";

const FIXED = new Set(["/v1/messages", "/v1/messages/count_tokens", "/v1/responses"]);
const GEMINI = /^\/v1(?:beta)?\/models\/(.+):(generateContent|streamGenerateContent|countTokens)$/;
export const isCompat = (p) => FIXED.has(p) || GEMINI.test(p);

export async function handleCompat(app, req, res, path, cors) {
  const t0 = Date.now();
  const g = path.match(GEMINI);
  // Gemini clients send the key as x-goog-api-key or ?key=
  const gKey = req.headers["x-goog-api-key"] || new URL(req.url, "http://x").searchParams.get("key");
  if (g && gKey) req.headers["x-api-key"] = gKey;
  const client = app.authenticate(req);
  const body = await readJson(req, app.config.maxBodyBytes);
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new HttpError(400, "The request body must be a JSON object.");
  if (body.previous_response_id) throw new HttpError(400, "UAKS does not store responses. Send the full conversation in `input`.", { code: "previous_response_not_supported" });
  const estimate = () => Math.ceil(JSON.stringify(body).length / 4);
  if (path.endsWith("count_tokens")) return sendJson(res, 200, { input_tokens: estimate() }, cors);
  if (g?.[2] === "countTokens") return sendJson(res, 200, { totalTokens: estimate() }, cors);
  const kind = g ? "gemini" : path === "/v1/messages" ? "anthropic" : "responses";
  const wantStream = g ? g[2] === "streamGenerateContent" : !!body.stream;
  let chat;
  let custom;
  try {
    ({ chat, custom } = g ? { chat: fromGemini(body, decodeURIComponent(g[1])) } : kind === "anthropic" ? { chat: fromAnthropic(body) } : fromResponses(body));
  } catch {
    throw new HttpError(400, "The request body does not match this API's format.", { code: "invalid_request" });
  }
  const asked = chat.model;
  if (wantsWeb(body)) chat.uaks_web = true;
  chat.model = mapModel(app, chat.model);
  for (const m of String(chat.model).split(","))
    if (!matchesAny(client.models, m.trim())) throw new HttpError(403, `This client key may not use "${m.trim()}".`, { type: "permission_error", code: "model_not_allowed" });

  const ac = new AbortController();
  let upstream;
  // the router stops listening to the signal once headers arrive, so a live stream is cancelled here
  res.on("close", () => {
    if (res.writableEnded) return;
    ac.abort();
    upstream?.cancel().catch(() => {});
  });
  let ping;
  if (wantStream) {
    res.writeHead(200, { ...cors, "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache" });
    ping = setInterval(() => res.write(": uaks keep-alive\n\n"), 10_000);
  }
  const record = (extra) => app.stats.record({ client: client.label, agent: detectApp(req), route: clip(chat.model, 80), ms: Date.now() - t0, stream: wantStream, ...extra });
  try {
    const r = await dispatch(app, { path: "/chat/completions", body: { ...chat, stream: wantStream }, signal: ac.signal, stream: wantStream, allowed: client.models, client: client.label });
    upstream = r.out.reader;
    if (res.destroyed) upstream?.cancel().catch(() => {});
    const writer = wantStream && (kind === "gemini" ? geminiStream(res) : kind === "anthropic" ? anthropicStream(res, asked) : responsesStream(res, custom));
    const all = collector();
    let end;
    for await (const e of events(r.out)) {
      if (e.end) end = e.end;
      else {
        all.add(e);
        if (e.cite) continue;
        if (writer) writer.add(e);
      }
    }
    // Anthropic citations need data only Anthropic can issue, so sources go out as text
    if (kind === "anthropic" && all.cites().length) {
      const extra = { text: "\n\nSources:\n" + all.cites().map((c) => `- ${c.title}: ${c.url}`).join("\n") };
      all.add(extra);
      if (writer) writer.add(extra);
    }
    const json = all.chat(end);
    const result = kind === "gemini" ? toGemini(json) : kind === "anthropic" ? toAnthropic(json, asked) : toResponses(json, asked, custom);
    record({ provider: r.provider.id, model: r.target.model, key: r.key.label, status: 200, attempts: r.attempts.length, tokens: end.usage?.total_tokens ?? null, detail: r.attempts.length > 1 ? attemptDetail(r.attempts) : null });
    if (writer) writer.end(result);
    else sendJson(res, 200, result, { ...cors, ...uaksHeaders(r) });
  } catch (e) {
    record({ status: e.status || 500, attempts: e.extra?.attempts?.length || 0, error: clip(e.message, 200), detail: e.detail || null });
    const error = { type: e.type || "api_error", code: e.code, message: e.message };
    if (wantStream && kind === "gemini") return res.end(`data: ${JSON.stringify({ error: { code: e.status || 500, message: e.message, status: "INTERNAL" } })}\n\n`);
    if (wantStream) return res.end(kind === "anthropic" ? sse("error", { error }) : sse("response.failed", { response: { status: "failed", error } }));
    sendJson(res, e.status || 500, { type: "error", error }, cors);
  } finally {
    clearInterval(ping);
    upstream?.cancel().catch(() => {});
  }
}

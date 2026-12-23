/** uaks/inline: autocomplete. Fast models race, the first good answer wins, a slow one never blocks typing. */
import { createHash } from "node:crypto";
import { HttpError } from "../util.js";
import { DEFAULT_INLINE } from "./config.js";
import { sortByHealth } from "../health/index.js";
import { cleanInsert } from "./clean.js";
import { inlineMessages, split } from "./prompt.js";

export const INLINE_MODEL = "uaks/inline";
const cache = new Map(); // small LRU

function reply(base, args, text, model) {
  const raw = args.path === "/completions"
    ? { id: "cmpl-uaks", object: "text_completion", created: Math.floor(Date.now() / 1000), model: INLINE_MODEL, choices: [{ index: 0, text, finish_reason: "stop" }] }
    : { id: "chatcmpl-uaks", object: "chat.completion", created: Math.floor(Date.now() / 1000), model: INLINE_MODEL, choices: [{ index: 0, message: { role: "assistant", content: text }, finish_reason: "stop" }] };
  const out = { ...(base?.out || { kind: "ok", stream: false, status: 200, contentType: "application/json" }), buf: Buffer.from(JSON.stringify(raw)), wantsStream: !!args.body.stream, usage: base?.out?.usage };
  return { provider: { id: "uaks" }, target: { model }, key: { label: "-" }, ...base, attempts: base?.attempts || [], out };
}

export async function inlineDispatch(app, args, run) {
  const cfg = app.settings.auto?.inline || DEFAULT_INLINE;
  if (!cfg.models.length) throw new HttpError(400, "uaks/inline has no fast models yet. Add 2 or 3 small, fast ones (flash, mini, small, codestral) at /ui/auto.", { code: "inline_not_configured" });
  const { prefix, suffix } = split(args.body);
  const key = createHash("sha1").update(`${cfg.models}\0${args.body.max_tokens ?? ""}\0${prefix.slice(-1500)}\0${suffix.slice(0, 300)}`).digest("hex");
  // a key limited to some models must not be served what another model wrote
  const shared = cfg.cache && !args.allow;
  if (shared && cache.has(key)) {
    const hit = cache.get(key);
    cache.delete(key);
    cache.set(key, hit);
    return reply(null, args, hit, "cache");
  }

  const stop = new AbortController();
  const signal = args.signal ? AbortSignal.any([args.signal, stop.signal]) : stop.signal;
  let timedOut = false;
  const timer = setTimeout(() => ((timedOut = true), stop.abort()), cfg.timeoutMs);
  const ordered = sortByHealth(app, cfg.models); // the fastest recent models race first
  const racers = ordered.slice(0, cfg.race);
  const body = { messages: inlineMessages(args.body), max_tokens: Math.min(Math.max(1, Number(args.body.max_tokens) || cfg.maxTokens), cfg.maxTokens * 2), temperature: args.body.temperature ?? 0.2, stream: false };
  const jobs = racers.map((m, i) =>
    run(app, { ...args, path: "/chat/completions", signal, stream: false, body: { ...body, model: [m, ...ordered.filter((x) => !racers.includes(x))].join(",") } }).then((r) => {
      const text = cleanInsert(JSON.parse(r.out.buf.toString("utf8")).choices?.[0]?.message?.content, prefix, suffix);
      if (!text.trim()) throw new Error("empty");
      return { r, text };
    }));
  try {
    const { r, text } = await Promise.any(jobs);
    if (shared) {
      cache.set(key, text);
      if (cache.size > 300) cache.delete(cache.keys().next().value);
    }
    return reply(r, args, text, r.target?.model);
  } catch (e) {
    if (args.signal?.aborted) throw new HttpError(499, "Client closed the request.", { code: "client_closed" });
    // too slow: an empty suggestion costs the editor nothing, an error would pop up while typing
    if (timedOut) return reply(null, args, "", "timeout");
    throw e.errors?.find((x) => x.status) || new HttpError(502, "No fast model produced a suggestion.", { code: "inline_failed" });
  } finally {
    clearTimeout(timer);
    stop.abort(); // the slower racers are no longer needed
  }
}

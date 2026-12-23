import { HttpError, clip, safeJson } from "../util.js";
import { cooldownFromHeaders } from "./pool.js";
import { VERSION } from "../app.js";
import { isAnthropicNative, messagesUrl, toMessages, fromMessage } from "../upstream/anthropic.js";
import { chatReader } from "../upstream/anthropic-stream.js";
import { MULTI_MODEL, multiDispatch } from "../multi/index.js";
import { check as checkBudget, add as addUsage } from "../safety/budget.js";
import { record as recordHealth } from "../health/index.js";
import { sanitize } from "./sanitize.js";
import { RAW_MODEL, rawDispatch } from "../inline/raw.js";
import { INLINE_MODEL, inlineDispatch } from "../inline/index.js";
import { assertAutoOn } from "../auto/index.js";
import { AGENT_MODEL, agentDispatch } from "../agent/index.js";
import { narrow } from "./access.js";
import { idleReader } from "./idle.js";
import { repair } from "../free/repair.js";
import { fixToolArgs } from "../free/repairjson.js";
import { EMBED_MODEL, embedDispatch } from "../inline/embed.js";
import { parseCalls, emulate } from "../free/tools.js";
import { markDead, isDead, markNoTools, hasNoTools } from "../free/dead.js";
import { isAuto, autoDispatch } from "../auto/index.js";

const NOKEY = { id: "nokey", label: "no key", sealed: null };
const DECODER = new TextDecoder();

/** model string -> ordered list of {provider, model} targets.
 *  Accepts a route name, "provider/model", or a comma separated list of either ("groq/a,openrouter/b"). */
export function resolveChain(app, modelStr) {
  const raw = String(modelStr ?? "").trim();
  if (!raw) throw new HttpError(400, "Missing `model`. Use a route name or provider/model.", { code: "model_required" });
  const chain = [];
  const expand = (name) => {
    const alias = app.aliases.get(name);
    if (alias && alias.enabled !== false) {
      let t = alias.targets.map((x) => ({ provider: x.provider, model: x.model, via: alias.id }));
      if (alias.strategy === "balance" && t.length > 1) {
        const n = app.rr.get(alias.id) || 0;
        app.rr.set(alias.id, n + 1);
        const s = n % t.length;
        t = [...t.slice(s), ...t.slice(0, s)];
      }
      chain.push(...t);
      return true;
    }
    const i = name.indexOf("/");
    if (i > 0 && app.providers.has(name.slice(0, i))) {
      chain.push({ provider: name.slice(0, i), model: name.slice(i + 1), via: null });
      return true;
    }
    return false;
  };
  const unknown = raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .filter((p) => !expand(p));
  if (unknown.length) {
    const fb = app.settings.fallbackAlias;
    if (!chain.length && fb && expand(fb)) {
      /* the fallback route answers for names nobody configured */
    } else {
      const routes = [...app.aliases.keys()];
      const provs = [...app.providers.keys()];
      throw new HttpError(
        404,
        `Unknown model "${unknown[0]}". Use a route name (${routes.join(", ") || "none yet"}) or provider/model with a provider from: ${provs.join(", ") || "none yet"}.`,
        { code: "model_not_found" }
      );
    }
  }
  const seen = new Set();
  return chain.filter((t) => {
    const k = `${t.provider}\u0000${t.model}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

// Provider-side safety filters. These say "this text was refused", not "this key is bad" or "this provider is down".
const CONTENT_RE = new RegExp(
  [
    "content[ _-]?(safety|filter|policy|moderation|management|security)",
    "safety[ _-]?(screen|check|filter|system|polic|review)",
    "(sensitive|unsafe|harmful|inappropriate|prohibited) (content|input|information|words|prompt)",
    "violat\\w* (our |the |its )?(usage|content|safety|polic|terms)",
    "(flagged|blocked|rejected|refused)\\b.{0,50}(safety|moderation|polic|content|filter)",
    "moderation",
    "content_filter|contentFilter|content_policy",
    "\\b1301\\b",
    "不安全|敏感内容|内容安全|违规",
  ].join("|"),
  "i"
);
/** true when a 4xx answer is a safety/content-filter refusal of the input */
export function isContentRejection(status, text) {
  return (status === 400 || status === 403 || status === 422 || status === 451) && CONTENT_RE.test(String(text || ""));
}

/** one line per attempt, with the provider's own message, for the admin request log (never sent to API clients) */
export const attemptDetail = (attempts) =>
  attempts.map((a) => ({ provider: a.provider, model: a.model, key: a.key || null, status: a.status ?? null, kind: a.kind || null, ms: a.ms ?? null, message: a.message ? clip(a.message, 200) : null, skipped: a.skipped || null }));

function classify(status) {
  if (status === 429) return "ratelimit";
  if (status === 401) return "auth";
  if (status === 402) return "quota";
  if (status === 403) return "forbidden";
  if (status === 408 || status === 425 || status >= 500) return "server";
  return "client";
}

function failure(status, text, headers) {
  const kind = isContentRejection(status, text) ? "content" : classify(status);
  const j = safeJson(text);
  const message = (typeof j?.error === "string" ? j.error : j?.error?.message) || j?.message || clip(text, 200) || `HTTP ${status}`;
  const out = { kind, status, message: clip(message, 300), body: text, headers };
  if (kind === "ratelimit") {
    out.retryAfterMs = cooldownFromHeaders(headers);
    out.daily = /per[- ]day|daily|requests per day|\bRPD\b|quota/i.test(text);
  }
  return out;
}

/** some providers answer 200 and put the error in the first event / body */
function sniffError(text) {
  const m = text.match(/^\s*(?:data:\s*)?(\{[^\n]*)/);
  if (!m) return null;
  const j = safeJson(m[1]);
  if (!j || !j.error || j.choices) return null;
  const code = Number(j.error.code ?? j.error.status);
  return { status: code >= 400 && code < 600 ? code : 502 };
}

function usageOf(textOrBuf) {
  const t = typeof textOrBuf === "string" ? textOrBuf : textOrBuf.toString("utf8");
  const num = (k) => {
    const all = [...t.matchAll(new RegExp(`"${k}"\\s*:\\s*(\\d+)`, "g"))];
    return all.length ? Number(all[all.length - 1][1]) : null;
  };
  const total = num("total_tokens");
  const prompt = num("prompt_tokens");
  const completion = num("completion_tokens");
  return total == null && prompt == null ? null : { prompt, completion, total: total ?? (prompt || 0) + (completion || 0) };
}

async function tryOnce(app, provider, key, target, path, body, ctx, fixed, depth = 0, emulated = null) {
  const st = app.settings;
  let secret = "";
  if (key !== NOKEY) {
    try {
      secret = app.secretFor(key);
    } catch (e) {
      return { kind: "local", status: 0, message: e.message };
    }
  }
  let payload = fixed || sanitize({ ...body, model: target.model });
  // a model that already refused tools gets them described in text straight away, without a failed request first
  if (!fixed && payload.tools?.length && hasNoTools(app, target)) {
    emulated = payload.tools;
    payload = emulate(payload);
  }
  for (const p of provider.dropParams || []) delete payload[p];
  const native = path === "/chat/completions" && isAnthropicNative(provider.baseUrl);
  const web = payload.uaks_web;
  if (web && !native) delete payload.uaks_web;
  if (web && /openrouter\.ai/.test(provider.baseUrl) && !payload.tools?.some((t) => t.type === "openrouter:web_search")) payload.tools = [...(payload.tools || []), { type: "openrouter:web_search" }];
  const headers = {
    ...app._authHeaders(provider, secret),
    "content-type": "application/json",
    accept: ctx.stream ? "text/event-stream" : "application/json",
  };
  const ac = new AbortController();
  const onAbort = () => ac.abort(new Error("client_gone"));
  ctx.signal?.addEventListener("abort", onAbort, { once: true });
  const timeoutMs = ctx.stream ? st.firstByteTimeoutMs : st.totalTimeoutMs;
  const timer = setTimeout(() => ac.abort(new Error("timeout")), timeoutMs);
  try {
    const res = await fetch(native ? messagesUrl(provider.baseUrl) : provider.baseUrl + path, { method: "POST", headers, body: JSON.stringify(native ? toMessages(payload) : payload), signal: ac.signal });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      const bad = failure(res.status, text, res.headers);
      const next = depth < 3 && repair(payload, res.status, bad.message);
      if (next?.tools) markNoTools(app, target);
      return next ? await tryOnce(app, provider, key, target, path, body, ctx, next.payload, depth + 1, next.tools || emulated) : bad;
    }
    const ct = res.headers.get("content-type") || "";
    if (ctx.stream && /text\/event-stream/i.test(ct) && res.body) {
      const reader = idleReader(native ? chatReader(res.body.getReader()) : res.body.getReader(), st.totalTimeoutMs);
      const first = await reader.read();
      if (first.done || !first.value?.length) return { kind: "server", status: 502, message: "The provider sent an empty stream." };
      const text = DECODER.decode(first.value);
      const bad = sniffError(text);
      if (bad) {
        reader.cancel().catch(() => {});
        return failure(bad.status, text, res.headers);
      }
      return { kind: "ok", stream: true, status: res.status, reader, first: Buffer.from(first.value) };
    }
    let buf = Buffer.from(await res.arrayBuffer());
    if (native) buf = Buffer.from(JSON.stringify(fromMessage(JSON.parse(buf.toString("utf8")))));
    if (!emulated && payload.tools?.length && /json/i.test(ct)) buf = fixToolArgs(buf);
    if (emulated) buf = Buffer.from(JSON.stringify(parseCalls(JSON.parse(buf.toString("utf8")), emulated)));
    if (/json/i.test(ct) && buf.length < 256 * 1024) {
      const j = safeJson(buf.toString("utf8"));
      if (j?.error && !j.choices && !j.data && !j.output) {
        const code = Number(j.error.code ?? j.error.status);
        return failure(code >= 400 && code < 600 ? code : 502, buf.toString("utf8"), res.headers);
      }
    }
    return { kind: "ok", stream: false, wantsStream: !!ctx.stream, status: res.status, contentType: ct || "application/json", buf, usage: usageOf(buf.subarray(-8192)) };
  } catch (e) {
    if (ctx.signal?.aborted) throw new HttpError(499, "Client closed the request.", { code: "client_closed" });
    const timedOut = /timeout/i.test(String(e?.message)) || e?.name === "TimeoutError" || e?.name === "AbortError";
    return { kind: "network", status: 0, message: timedOut ? `No response within ${Math.round(timeoutMs / 1000)}s.` : `Connection failed: ${e.cause?.code || e.message}` };
  } finally {
    clearTimeout(timer);
    ctx.signal?.removeEventListener("abort", onAbort);
  }
}

/** Runs one request through the chain: rotate keys, then fall through to the next target. */
export async function dispatch(app, input) {
  const args = narrow(input);
  if (args.client) checkBudget(app, args.client);
  try {
    const r = await route(app, args);
    recordHealth(app, r.attempts);
    if (args.client) addUsage(app, args.client, r);
    return r;
  } catch (e) {
    recordHealth(app, e.extra?.attempts);
    throw e;
  }
}

async function route(app, args) {
  if (args.body.model === EMBED_MODEL) return embedDispatch(app, args, dispatchChain);
  if (args.body.model === RAW_MODEL) return rawDispatch(app, args, dispatchChain);
  if (args.body.model === INLINE_MODEL) return inlineDispatch(app, args, dispatchChain);
  if (args.body.model === AGENT_MODEL) return agentDispatch(app, args, (a, x) => autoDispatch(a, { ...x, internal: true }, dispatchChain));
  if (args.body.model === MULTI_MODEL) return multiDispatch(app, args, dispatchChain);
  if (isAuto(args.body.model)) assertAutoOn(app);
  // chat apps that send no tools get UAKS's tools on uaks/auto too (switch off under Plugins)
  if (isAuto(args.body.model) && app.settings.tools?.inject !== false && app.settings.tools?.enabled !== false && !args.body.tools?.length && args.path.endsWith("/chat/completions") && !args.body.response_format && !args.body.functions && !args.body.tool_choice && !(args.body.n > 1))
    return agentDispatch(app, args, (a, x) => autoDispatch(a, { ...x, internal: true }, dispatchChain));
  return isAuto(args.body.model) ? autoDispatch(app, args, dispatchChain) : dispatchChain(app, args);
}

async function dispatchChain(app, args) {
  try {
    return await runChain(app, args);
  } catch (e) {
    const wait = Number(e.headers?.["retry-after"]);
    if (!app.settings.auto?.saver || e.status !== 429 || !(wait <= 20) || args.signal?.aborted) throw e;
    await new Promise((ok) => setTimeout(ok, wait * 1000));
    return runChain(app, args);
  }
}

async function runChain(app, { path, body, signal, stream = false, allow }) {
  const chain = resolveChain(app, body.model).filter((t) => !allow || allow(t));
  if (!chain.length && allow) throw new HttpError(403, "This client key may not use any model behind this route.", { type: "permission_error", code: "model_not_allowed" });
  const attempts = [];
  let last = null;
  for (const target of chain) {
    const provider = app.providers.get(target.provider);
    if (!provider || provider.enabled === false) {
      attempts.push({ provider: target.provider, model: target.model, skipped: "provider disabled" });
      continue;
    }
    if (chain.length > 1 && isDead(app, target)) {
      attempts.push({ provider: provider.id, model: target.model, skipped: "model was reported gone" });
      continue;
    }
    if (app.pool.breakerOpen(provider.id)) {
      attempts.push({ provider: provider.id, model: target.model, skipped: "provider is cooling down after repeated failures" });
      continue;
    }
    const keys = provider.authStyle === "none" ? [NOKEY] : app.pool.pick(provider.id, target.model, app.settings.keyStrategy);
    if (!keys.length) {
      attempts.push({ provider: provider.id, model: target.model, skipped: "no usable key (all disabled or cooling down)" });
      continue;
    }
    let serverErrors = 0;
    for (const key of keys.slice(0, app.settings.maxKeyAttempts)) {
      if (signal?.aborted) throw new HttpError(499, "Client closed the request.", { code: "client_closed" });
      const t0 = Date.now();
      const out = await tryOnce(app, provider, key, target, path, body, { signal, stream });
      const a = { provider: provider.id, model: target.model, key: key.label, status: out.status, kind: out.kind, ms: Date.now() - t0, message: out.kind === "ok" ? undefined : out.message };
      attempts.push(a);
      if (out.kind === "ok") {
        if (key !== NOKEY) app.pool.ok(key.id);
        app.pool.providerOk(provider.id);
        return { out, attempts, target, provider, key };
      }
      last = out;
      markDead(app, target, out);
      if (out.kind === "content") {
        if (key !== NOKEY) app.pool.neutral(key.id); // the text was refused: not the key's fault, not the provider's
      } else if (key !== NOKEY) app.pool.fail(key.id, target.model, provider.id, out);
      else if (out.kind === "server" || out.kind === "network") app.pool.providerFail(provider.id);
      if (out.kind === "client" || out.kind === "content") break; // the request itself is the problem here: try the next target, other keys would say the same
      if ((out.kind === "server" || out.kind === "network") && ++serverErrors >= 2) break;
    }
  }
  const err = buildFailure(app, chain, attempts, last);
  err.detail = attemptDetail(attempts);
  throw err;
}

// A provider's own error text goes to API clients only for failures that do not echo credentials.
// Rejected-key errors often quote part of the key ("Incorrect API key provided: sk-abc***xyz"), so those get a generic line.
const SAFE_TEXT = new Set(["server", "network", "client", "content", "local"]);
const GENERIC = {
  ratelimit: "the provider rate limited the request (HTTP 429)",
  auth: "the provider rejected the key (HTTP 401)",
  quota: "the provider reports no credit left (HTTP 402)",
  forbidden: "the provider refused access to that model (HTTP 403)",
};
const reasonFor = (o) => (!o ? "unknown" : SAFE_TEXT.has(o.kind) ? o.message : GENERIC[o.kind] || "the provider failed");

function buildFailure(app, chain, attempts, last) {
  const real = attempts.filter((a) => !a.skipped);
  const pub = attempts.map((a) => ({ provider: a.provider, model: a.model, status: a.status ?? null, kind: a.kind || null, skipped: a.skipped || null }));
  let soonest = Infinity;
  for (const t of chain) soonest = Math.min(soonest, app.pool.soonest(t.provider, t.model));
  const retry = Number.isFinite(soonest) && soonest > 0 ? { "retry-after": String(Math.max(1, Math.ceil(soonest / 1000))) } : null;
  if (!real.length) {
    return new HttpError(503, `No upstream is available for "${chain[0]?.via || chain[0]?.provider || "this model"}": ${attempts.map((a) => `${a.provider} (${a.skipped})`).join("; ")}.`, {
      type: "api_error",
      code: "no_upstream_available",
      headers: retry,
      extra: { attempts: pub },
    });
  }
  if (real.every((a) => a.kind === "ratelimit")) {
    return new HttpError(429, "Every key for this route is rate limited right now. Retry shortly.", { type: "rate_limit_error", code: "all_keys_rate_limited", headers: retry, extra: { attempts: pub } });
  }
  if (real.every((a) => a.kind === "content")) {
    // every provider refused the text, and asking again with the same text gets the same answer: say so, with a status clients do not retry
    const named = [...new Set(real.map((a) => a.provider))];
    const why = attempts.find((a) => a.kind === "content")?.message || "the input was refused";
    const shown = real.map((a) => ({ provider: a.provider, model: a.model, status: a.status ?? null, kind: "content", skipped: null, message: clip(a.message || "", 160) }));
    return new HttpError(400, `${named.length === 1 ? `The provider ${named[0]} rejected` : `Every provider tried (${named.join(", ")}) rejected`} this input on safety grounds: "${clip(why, 160)}". UAKS did not retry, because the same text gets the same answer. Change the prompt, or put a provider with a looser filter first in the route.`, {
      type: "invalid_request_error",
      code: "content_rejected",
      extra: { attempts: shown },
    });
  }
  if (chain.length === 1 && last?.kind === "client") {
    const e = new HttpError(last.status, last.message, { type: "invalid_request_error", code: "upstream_rejected_request", extra: { attempts: pub } });
    e.rawBody = last.body;
    return e;
  }
  return new HttpError(502, `All upstream attempts failed. Last error: ${reasonFor(last)}`, { type: "api_error", code: "all_upstreams_failed", headers: retry, extra: { attempts: pub } });
}

/** copies an upstream event stream to the client; resolves with token usage when the provider reported it */
export async function pumpStream(out, res) {
  const { reader, first } = out;
  let tail = Buffer.from(first).subarray(-4096);
  let closed = res.destroyed;
  const isEnd = (t) => /\[DONE\]|"finish_reason"\s*:\s*"/.test(t.toString("utf8"));
  let complete = isEnd(tail);
  const closedP = new Promise((r) => res.once("close", () => { closed = true; r(); }));
  try {
    res.write(first);
    for (;;) {
      const { done, value } = await Promise.race([reader.read(), closedP.then(() => ({ done: true }))]);
      if (done || closed) break;
      const b = Buffer.from(value);
      tail = Buffer.concat([tail, b]).subarray(-4096);
      complete ||= isEnd(tail);
      if (!res.write(b)) await Promise.race([new Promise((r) => res.once("drain", r)), closedP]);
    }
    if (!closed && !complete) throw new Error("the stream ended before the answer was finished");
    if (!closed) res.end();
  } catch (e) {
    if (!closed) {
      res.write(`data: ${JSON.stringify({ error: { message: `The provider interrupted the stream: ${e.message}`, type: "api_error", code: "stream_interrupted" } })}\n\n`);
      res.write("data: [DONE]\n\n");
      res.end();
    }
  } finally {
    reader.cancel().catch(() => {});
  }
  return { usage: usageOf(tail), clientClosed: closed };
}

export const uaksHeaders = (r) => ({
  "x-uaks-provider": r.provider.id,
  "x-uaks-model": r.target.model,
  "x-uaks-attempts": String(r.attempts.length),
  "x-uaks-version": VERSION,
});

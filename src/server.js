import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { HttpError, errorBody, matchesAny, clip } from "./util.js";
import { dispatch, pumpStream, uaksHeaders, attemptDetail } from "./core/router.js";
import { toSse } from "./core/sse.js";
import { handleOllama, isOllama } from "./compat/ollama.js";
import { detectApp } from "./compat/profile.js";
import { handleCompat, isCompat } from "./compat/handler.js";
import { handleAdmin } from "./admin.js";
import { sendJson, readJson } from "./http.js";
import { VERSION } from "./app.js";

const WEB = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "web");
const UI_FILES = {
  "/ui": ["index.html", "text/html; charset=utf-8"],
  "/ui/": ["index.html", "text/html; charset=utf-8"],
  "/ui/auto": ["auto.html", "text/html; charset=utf-8"],
  "/ui/plugins": ["plugins.html", "text/html; charset=utf-8"],
  "/ui/plugins/toast.js": ["plugins/toast.js", "text/javascript; charset=utf-8"],
  "/ui/plugins/mcp.js": ["plugins/mcp.js", "text/javascript; charset=utf-8"],
  "/ui/plugins/skills.js": ["plugins/skills.js", "text/javascript; charset=utf-8"],
  "/ui/shell.css": ["shell.css", "text/css; charset=utf-8"],
  "/ui/plugins.css": ["plugins.css", "text/css; charset=utf-8"],
  "/ui/plugins/tools.js": ["plugins/tools.js", "text/javascript; charset=utf-8"],
  "/ui/plugins/main.js": ["plugins/main.js", "text/javascript; charset=utf-8"],
  "/ui/picker.css": ["picker.css", "text/css; charset=utf-8"],
  "/ui/auto/catalog.js": ["auto/catalog.js", "text/javascript; charset=utf-8"],
  "/ui/auto/picker.js": ["auto/picker.js", "text/javascript; charset=utf-8"],
  "/ui/auto/chips.js": ["auto/chips.js", "text/javascript; charset=utf-8"],
  "/ui/safety": ["safety.html", "text/html; charset=utf-8"],
  "/ui/safety/main.js": ["safety/main.js", "text/javascript; charset=utf-8"],
  "/ui/auto/tune.js": ["auto/tune.js", "text/javascript; charset=utf-8"],
  "/ui/auto/inline.js": ["auto/inline.js", "text/javascript; charset=utf-8"],
  "/ui/auto/multi.js": ["auto/multi.js", "text/javascript; charset=utf-8"],
  "/ui/auto/main.js": ["auto/main.js", "text/javascript; charset=utf-8"],
  "/ui/auto/api.js": ["auto/api.js", "text/javascript; charset=utf-8"],
  "/ui/auto/dom.js": ["auto/dom.js", "text/javascript; charset=utf-8"],
  "/ui/auto/card.js": ["auto/card.js", "text/javascript; charset=utf-8"],
  "/ui/auto/tools.js": ["auto/tools.js", "text/javascript; charset=utf-8"],
  "/ui/auto.css": ["auto.css", "text/css; charset=utf-8"],
  "/ui/app.css": ["app.css", "text/css; charset=utf-8"],
  "/ui/app.js": ["app.js", "text/javascript; charset=utf-8"],
  "/ui/favicon.svg": ["favicon.svg", "image/svg+xml"],
};
const UI_CSP = "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const PROXY_PATHS = new Set(["/v1/chat/completions", "/v1/completions", "/v1/embeddings", "/v1/images/generations", "/v1/moderations"]);

/** requests that arrived through the Cloudflare tunnel carry these headers; direct local requests do not */
export const isTunneled = (req) => !!(req.headers["cf-connecting-ip"] || req.headers["cf-ray"] || req.headers["x-forwarded-for"]);

function corsHeaders(app, req) {
  const allow = app.settings.cors || "*";
  const origin = req.headers.origin;
  const h = {
    "access-control-allow-methods": "GET, POST, OPTIONS",
    "access-control-allow-headers": req.headers["access-control-request-headers"] || "authorization, content-type, x-api-key",
    "access-control-max-age": "600",
  };
  if (allow === "*") h["access-control-allow-origin"] = "*";
  else if (origin && allow.split(",").map((s) => s.trim()).includes(origin)) {
    h["access-control-allow-origin"] = origin;
    h.vary = "Origin";
  }
  return h;
}

const CAPS = { context_length: 128000, max_output_tokens: 16384, capabilities: { tools: true, streaming: true, vision: true } };

/** tools like VS Code read these fields; real limits depend on the model behind the route */
export function listModels(app) {
  const r = baseModels(app);
  const known = (id) => {
    const [pid, ...rest] = id.split("/");
    return app.models.get(pid)?.ctx?.[rest.join("/")];
  };
  return { ...r, data: r.data.map((m) => ({ ...CAPS, ...(known(m.id) && { context_length: known(m.id) }), ...m })) };
}

function baseModels(app) {
  const created = Math.floor(Date.now() / 1000);
  const data = [];
  data.push({ id: "uaks/embed", object: "model", created, owned_by: "uaks" });
  data.push({ id: "uaks/raw", object: "model", created, owned_by: "uaks" });
  data.push({ id: "uaks/inline", object: "model", created, owned_by: "uaks" });
  data.push({ id: "uaks/agent", object: "model", created, owned_by: "uaks" });
  data.push({ id: "uaks/multi", object: "model", created, owned_by: "uaks" });
  data.push({ id: "uaks/auto", object: "model", created, owned_by: "uaks" });
  for (const a of app.aliases.values()) if (a.enabled !== false) data.push({ id: a.id, object: "model", created, owned_by: "uaks" });
  for (const p of app.providers.values()) {
    if (p.enabled === false) continue;
    const ids = new Set([...(p.models || []), ...(app.models.get(p.id)?.ids || [])]);
    for (const id of ids) data.push({ id: `${p.id}/${id}`, object: "model", created, owned_by: p.id });
  }
  return { object: "list", data: data.slice(0, 3000) };
}

async function handleProxy(app, req, res, pathname, cors) {
  const t0 = Date.now();
  const client = app.authenticate(req);
  const body = await readJson(req, app.config.maxBodyBytes);
  if (!body || typeof body !== "object" || Array.isArray(body)) throw new HttpError(400, "The request body must be a JSON object.");
  if (req.uaksModel && !body.model) body.model = req.uaksModel;
  const agent = detectApp(req);
  const model = String(body.model ?? "");
  for (const part of model.split(",")) {
    if (!matchesAny(client.models, part.trim())) {
      throw new HttpError(403, `This client key may not use "${part.trim()}".`, { type: "permission_error", code: "model_not_allowed" });
    }
  }
  const ac = new AbortController();
  res.on("close", () => {
    if (!res.writableEnded) ac.abort();
  });
  const stream = body.stream === true;
  const sseHead = { ...cors, "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache, no-transform", connection: "keep-alive", "x-accel-buffering": "no" };
  // While the provider is slow (or UAKS is trying the next key), keep the connection alive so tunnels and proxies do not cut it.
  // Once the answer starts, the status code is already 200, so a later failure is delivered as an event.
  const keepMs = stream ? (app.settings.streamKeepAliveSeconds || 0) * 1000 : 0;
  let committed = false;
  let kaTimer = null;
  let kaTick = null;
  const stopKeepAlive = () => {
    clearTimeout(kaTimer);
    clearInterval(kaTick);
  };
  if (keepMs) {
    kaTimer = setTimeout(() => {
      if (res.headersSent || res.destroyed) return;
      committed = true;
      res.writeHead(200, sseHead);
      res.write(": uaks is waiting for a provider\n\n");
      kaTick = setInterval(() => !res.destroyed && res.write(": uaks keep-alive\n\n"), Math.min(keepMs, 10_000));
    }, keepMs);
  }
  let r;
  try {
    r = await dispatch(app, { path: pathname.slice(3), body, signal: ac.signal, stream, allowed: client.models, client: client.label });
  } catch (e) {
    stopKeepAlive();
    if (e.status !== 499) {
      app.stats.record({ client: client.label, agent, route: clip(model, 80), status: e.status || 500, ms: Date.now() - t0, attempts: e.extra?.attempts?.length || 0, stream, error: clip(e.message, 200), detail: e.detail || null });
    }
    if (committed) {
      if (!res.destroyed) {
        res.write(`data: ${JSON.stringify(errorBody(e))}\n\n`);
        res.write("data: [DONE]\n\n");
        res.end();
      }
      return;
    }
    throw e;
  }
  stopKeepAlive();
  const hdr = { ...cors, ...uaksHeaders(r) };
  const rec = (status, usage) =>
    app.stats.record({ client: client.label, agent, route: clip(model, 80), provider: r.provider.id, model: r.target.model, key: r.key.label, status, ms: Date.now() - t0, attempts: r.attempts.length, stream, tokens: usage?.total ?? null, detail: r.attempts.length > 1 ? attemptDetail(r.attempts) : null });
  const head = (extra = {}) => {
    if (committed) res.write(`: uaks provider=${r.provider.id} model=${r.target.model} attempts=${r.attempts.length}\n\n`);
    else res.writeHead(200, { ...sseHead, ...hdr, ...extra });
  };
  if (r.out.stream) {
    head();
    const done = await pumpStream(r.out, res);
    rec(done.clientClosed ? 499 : 200, done.usage);
    return;
  }
  // the client asked for a stream but the provider answered with a finished completion: send it as events
  const events = r.out.wantsStream ? toSse(r.out.buf, { path: pathname.slice(3), includeUsage: body.stream_options?.include_usage === true }) : null;
  if (events) {
    head({ "x-uaks-stream": "simulated" });
    res.end(events);
    rec(200, r.out.usage);
    return;
  }
  if (committed) {
    // cannot send plain JSON after the event-stream headers: wrap it so the client still gets the answer
    res.write(`data: ${r.out.buf.toString("utf8").replace(/\s*\n\s*/g, " ")}\n\n`);
    res.write("data: [DONE]\n\n");
    res.end();
    rec(r.out.status, r.out.usage);
    return;
  }
  res.writeHead(r.out.status, { ...hdr, "content-type": r.out.contentType, "content-length": r.out.buf.length });
  res.end(r.out.buf);
  rec(r.out.status, r.out.usage);
}

function serveUi(res, urlPath) {
  const f = UI_FILES[urlPath];
  if (!f) return false;
  let buf;
  try {
    buf = fs.readFileSync(path.join(WEB, f[0]));
  } catch {
    return false;
  }
  res.writeHead(200, { "content-type": f[1], "content-length": buf.length, "cache-control": "no-cache", "content-security-policy": UI_CSP, "x-content-type-options": "nosniff", "referrer-policy": "no-referrer" });
  res.end(buf);
  return true;
}

export function createServer(app) {
  return http.createServer(async (req, res) => {
    let cors = {};
    try {
      const url = new URL(req.url, "http://localhost");
      // some tools leave /v1 out of the base URL, others add it twice
      let p = url.pathname.replace(/^\/v1\/v1\//, "/v1/").replace(/^\/openai\/v1\//, "/v1/");
      // Azure-style address: the deployment name is the model
      const az = p.match(/^\/openai\/deployments\/([^/]+)\/(chat\/completions|completions|embeddings)$/);
      if (az) [p, req.uaksModel] = [`/v1/${az[2]}`, (() => { try { return decodeURIComponent(az[1]); } catch { throw new HttpError(400, "The deployment name in the address is not valid."); } })()];
      if (req.headers["api-key"] && !req.headers.authorization) req.headers["x-api-key"] = req.headers["api-key"];
      if (/^\/(chat\/completions|completions|embeddings|models|messages(\/count_tokens)?|responses)$/.test(p)) p = "/v1" + p;
      const tunneled = isTunneled(req);

      if (p.startsWith("/v1/") || p.startsWith("/v1beta/") || p === "/.well-known/uaks") {
        cors = corsHeaders(app, req);
        if (req.method === "OPTIONS") {
          res.writeHead(204, cors);
          return res.end();
        }
      }
      if (p === "/health") return sendJson(res, 200, { ok: true, version: VERSION });
      if (p === "/.well-known/uaks") {
        return sendJson(res, 200, { name: "horrorxUAKS", version: VERSION, openai_base_url: "/v1", endpoints: [...PROXY_PATHS, "/v1/models"], auth: "Authorization: Bearer <client key>" }, cors);
      }
      if (p === "/v1/models" && req.method === "GET") {
        app.authenticate(req);
        return sendJson(res, 200, listModels(app), cors);
      }
      if (isOllama(p)) return await handleOllama(app, req, res, p, cors);
      if (isCompat(p)) {
        if (req.method !== "POST") throw new HttpError(405, "Use POST.");
        return await handleCompat(app, req, res, p, cors);
      }
      if (PROXY_PATHS.has(p)) {
        if (req.method !== "POST") throw new HttpError(405, "Use POST.");
        return await handleProxy(app, req, res, p, cors);
      }
      const adminBlocked = tunneled && !app.config.adminViaTunnel;
      if (p === "/" || p === "") {
        if (adminBlocked) {
          res.writeHead(200, { "content-type": "text/plain; charset=utf-8" });
          return res.end(`horrorxUAKS ${VERSION} is running.\nOpenAI-compatible API: ${"/v1"}\n`);
        }
        res.writeHead(302, { location: "/ui/" });
        return res.end();
      }
      if (p.startsWith("/ui")) {
        if (adminBlocked || !serveUi(res, p)) throw new HttpError(404, "Not found.", { code: "not_found" });
        return;
      }
      if (p.startsWith("/admin/api/")) {
        if (adminBlocked) {
          throw new HttpError(403, "The web UI and admin API are local-only while the tunnel is on. Open the UI on the machine that runs UAKS, or set UAKS_ADMIN_VIA_TUNNEL=1.", { code: "admin_local_only" });
        }
        app.checkAdmin(req);
        return await handleAdmin(app, req, res, url);
      }
      throw new HttpError(404, `No route for ${req.method} ${p}.`, { code: "not_found" });
    } catch (e) {
      if (e.status === 499) return res.destroyed || res.end();
      if (!(e instanceof HttpError)) {
        app.log.error("[uaks] unexpected error:", e);
        e = new HttpError(500, "Internal error.", { type: "api_error", code: "internal_error" });
      }
      if (res.headersSent) return res.end();
      if (e.rawBody) {
        res.writeHead(e.status, { "content-type": "application/json; charset=utf-8", ...cors });
        return res.end(e.rawBody);
      }
      sendJson(res, e.status, errorBody(e), { ...cors, ...(e.headers || {}) });
    }
  });
}

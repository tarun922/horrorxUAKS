import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { HttpError, errorBody, matchesAny, clip } from "./util.js";
import { dispatch, pumpStream, uaksHeaders } from "./core/router.js";
import { handleAdmin } from "./admin.js";
import { sendJson, readJson } from "./http.js";
import { VERSION } from "./app.js";

const WEB = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "web");
const UI_FILES = {
  "/ui": ["index.html", "text/html; charset=utf-8"],
  "/ui/": ["index.html", "text/html; charset=utf-8"],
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

function listModels(app) {
  const created = Math.floor(Date.now() / 1000);
  const data = [];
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
  let r;
  try {
    r = await dispatch(app, { path: pathname.slice(3), body, signal: ac.signal, stream });
  } catch (e) {
    if (e.status !== 499) {
      app.stats.record({ client: client.label, route: clip(model, 80), status: e.status || 500, ms: Date.now() - t0, attempts: e.extra?.attempts?.length || 0, stream, error: clip(e.message, 200) });
    }
    throw e;
  }
  const hdr = { ...cors, ...uaksHeaders(r) };
  const rec = (status, usage) =>
    app.stats.record({ client: client.label, route: clip(model, 80), provider: r.provider.id, model: r.target.model, key: r.key.label, status, ms: Date.now() - t0, attempts: r.attempts.length, stream, tokens: usage?.total ?? null });
  if (r.out.stream) {
    res.writeHead(200, { ...hdr, "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache, no-transform", connection: "keep-alive", "x-accel-buffering": "no" });
    const done = await pumpStream(r.out, res);
    rec(done.clientClosed ? 499 : 200, done.usage);
  } else {
    res.writeHead(r.out.status, { ...hdr, "content-type": r.out.contentType, "content-length": r.out.buf.length });
    res.end(r.out.buf);
    rec(r.out.status, r.out.usage);
  }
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
      const p = url.pathname;
      const tunneled = isTunneled(req);

      if (p.startsWith("/v1/") || p === "/.well-known/uaks") {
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

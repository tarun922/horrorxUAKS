import { HttpError, safeJson, clip } from "./util.js";
import { dispatch, attemptDetail } from "./core/router.js";
import { readJson, sendJson } from "./http.js";
import { DEFAULT_AUTO, cleanAuto } from "./auto/config.js";
import { plan } from "./auto/plan.js";

const splitKeys = (v) =>
  (Array.isArray(v) ? v : [v])
    .flatMap((x) => String(x ?? "").split(/[\s,]+/))
    .map((s) => s.trim())
    .filter(Boolean);

export async function handleAdmin(app, req, res, url) {
  const m = req.method;
  const p = url.pathname.replace(/^\/admin\/api/, "") || "/";
  const ok = (obj = {}, status = 200) => sendJson(res, status, obj);
  let g;

  if (m === "GET" && p === "/auto") {
    const models = [...app.aliases.keys()];
    for (const pr of app.providers.values()) for (const id of new Set([...(pr.models || []), ...(app.models.get(pr.id)?.ids || [])])) models.push(`${pr.id}/${id}`);
    return ok({ auto: app.settings.auto || DEFAULT_AUTO, defaults: DEFAULT_AUTO, models: models.slice(0, 2000) });
  }
  if (m === "POST" && p === "/auto/preview") {
    const b = await readJson(req);
    const cfg = cleanAuto(b.auto);
    return ok(plan(app, cfg, { messages: [{ role: "user", content: String(b.text || "") }] }));
  }
  if (m === "GET" && p === "/state") return ok(app.publicState());
  if (m === "GET" && p === "/stats") {
    return ok({ series: app.stats.series(90), lastMinute: app.stats.lastMinute(), totals: app.stats.total, recent: app.stats.list(Math.min(200, Number(url.searchParams.get("limit")) || 50)) });
  }

  if (m === "POST" && p === "/providers") {
    const b = await readJson(req);
    const doc = await app.addProvider(b);
    let keys = null;
    if (b.keys) keys = await app.addKeys(doc.id, splitKeys(b.keys), b.label);
    if (keys?.added || doc.authStyle === "none") app.refreshModels(doc.id).catch(() => {});
    return ok({ provider: doc, keys }, 201);
  }
  if ((g = p.match(/^\/providers\/([^/]+)$/))) {
    if (m === "PATCH") return ok({ provider: await app.updateProvider(g[1], await readJson(req)) });
    if (m === "DELETE") {
      await app.deleteProvider(g[1]);
      return ok();
    }
  }
  if ((g = p.match(/^\/providers\/([^/]+)\/keys$/)) && m === "POST") {
    const b = await readJson(req);
    const out = await app.addKeys(g[1], splitKeys(b.keys), b.label);
    if (out.added) app.refreshModels(g[1]).catch(() => {});
    return ok(out, 201);
  }
  if ((g = p.match(/^\/providers\/([^/]+)\/models\/refresh$/)) && m === "POST") {
    try {
      const e = await app.refreshModels(g[1]);
      return ok({ count: e.ids.length, at: e.at });
    } catch (e) {
      if (e instanceof HttpError) throw e;
      throw new HttpError(502, `Could not reach the provider: ${e.cause?.code || e.message}`);
    }
  }
  if ((g = p.match(/^\/keys\/([^/]+)$/))) {
    if (m === "PATCH") return ok({ key: app.publicKey(await app.updateKey(g[1], await readJson(req))) });
    if (m === "DELETE") {
      await app.deleteKey(g[1]);
      return ok();
    }
  }
  if ((g = p.match(/^\/keys\/([^/]+)\/test$/)) && m === "POST") return ok(await app.testKey(g[1]));

  if (m === "POST" && p === "/clients") return ok(await app.createClient(await readJson(req)), 201);
  if ((g = p.match(/^\/clients\/([^/]+)$/))) {
    if (m === "PATCH") return ok({ client: await app.updateClient(g[1], await readJson(req)) });
    if (m === "DELETE") {
      await app.deleteClient(g[1]);
      return ok();
    }
  }
  if ((g = p.match(/^\/aliases\/([^/]+)$/))) {
    const id = decodeURIComponent(g[1]);
    if (m === "PUT") return ok({ alias: await app.putAlias(id, await readJson(req)) });
    if (m === "DELETE") {
      await app.deleteAlias(id);
      return ok();
    }
  }
  if (m === "POST" && p === "/sync/verify") {
    try {
      return ok(await app.verifyStorage());
    } catch (e) {
      throw new HttpError(502, `Could not read from Firebase: ${e.message}`);
    }
  }
  if (m === "GET" && p === "/sync/local") {
    const lv = await app.refreshLocalVault();
    return ok(lv ? { applicable: true, ...lv } : { applicable: false });
  }
  if (m === "POST" && p === "/sync/import-local") {
    if (app.store.status.kind !== "firestore") throw new HttpError(400, "Keys are stored only on this computer, so there is nothing to import into Firebase. Set up Firebase first.");
    const b = req.headers["content-length"] === "0" || !req.headers["content-length"] ? {} : await readJson(req);
    try {
      const r = await app.syncLocalVault({ overwrite: b.overwrite === true });
      if (!r.found) return ok({ ...r, message: "There is no local vault with keys on this computer." });
      if (r.error) throw new HttpError(409, r.error);
      const n = (v, one, many = one + "s") => `${v} ${v === 1 ? one : many}`;
      return ok({ ...r, message: `Imported ${n(r.result.keys, "key")}, ${n(r.result.providers, "provider")}, ${n(r.result.clients, "client key")} and ${n(r.result.aliases, "route")} into Firebase.` });
    } catch (e) {
      if (e instanceof HttpError) throw e;
      throw new HttpError(502, `Could not write to Firebase: ${e.message}`);
    }
  }
  if (m === "PUT" && p === "/settings") return ok({ settings: await app.updateSettings(await readJson(req)) });

  if (m === "POST" && p === "/try") {
    const b = await readJson(req);
    const t0 = Date.now();
    const body = { model: String(b.model || ""), messages: [{ role: "user", content: clip(String(b.prompt || "Reply with the word ready."), 2000) }], max_tokens: 64, stream: false };
    try {
      const r = await dispatch(app, { path: "/chat/completions", body, stream: false });
      const j = safeJson(r.out.buf.toString("utf8"));
      const text = j?.choices?.[0]?.message?.content ?? j?.choices?.[0]?.text ?? "";
      app.stats.record({ client: "web ui", route: clip(body.model, 80), provider: r.provider.id, model: r.target.model, key: r.key.label, status: 200, ms: Date.now() - t0, attempts: r.attempts.length, stream: false, tokens: r.out.usage?.total ?? null });
      return ok({ ok: true, text: String(text), provider: r.provider.id, model: r.target.model, ms: Date.now() - t0, attempts: r.attempts });
    } catch (e) {
      if (!(e instanceof HttpError)) throw e;
      app.stats.record({ client: "web ui", route: clip(body.model, 80), status: e.status, ms: Date.now() - t0, attempts: e.extra?.attempts?.length || 0, stream: false, error: clip(e.message, 200), detail: e.detail || null });
      return ok({ ok: false, error: e.message, status: e.status, attempts: e.detail || e.extra?.attempts || [], ms: Date.now() - t0 });
    }
  }
  throw new HttpError(404, `No admin route for ${m} ${p}.`, { code: "not_found" });
}

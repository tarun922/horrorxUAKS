import { Vault, sha256, safeEqual, newClientKey } from "./crypto.js";
import { Pool } from "./core/pool.js";
import { Stats, Limiter } from "./core/stats.js";
import { PRESETS, GROUPS, CHECKED_ON } from "./providers/presets.js";
import { ID_RE, ALIAS_RE, HttpError, rid, slug, clip, clamp } from "./util.js";

export const VERSION = "0.1.0";
export const STRATEGIES = ["round-robin", "least-used", "random", "priority"];
import { isAnthropicNative } from "./upstream/anthropic.js";
import { cleanSafety } from "./safety/config.js";
import { cleanTools } from "./tools/config.js";
import { validateAuto } from "./auto/validate.js";
import { cleanAuto } from "./auto/config.js";

export const DEFAULT_SETTINGS = {
  keyStrategy: "round-robin",
  maxKeyAttempts: 3,
  firstByteTimeoutMs: 60_000,
  totalTimeoutMs: 300_000,
  streamKeepAliveSeconds: 15,
  fallbackAlias: "",
  cors: "*",
};
const BAD_HEADERS = new Set(["authorization", "host", "content-length", "connection", "transfer-encoding", "x-api-key", "content-type"]);

export function cleanBaseUrl(raw) {
  const text = String(raw || "").trim();
  if (/[{}<>]/.test(text)) throw new HttpError(400, "The Base URL still contains a placeholder such as {ACCOUNT_ID}. Replace it with your real value.");
  let u;
  try {
    u = new URL(text);
  } catch {
    throw new HttpError(400, "Base URL is not a valid URL. Example: https://api.example.com/v1");
  }
  if (!["http:", "https:"].includes(u.protocol)) throw new HttpError(400, "Base URL must start with http:// or https://");
  return u.origin + u.pathname.replace(/\/+$/, "");
}
const cleanHeaders = (h) => {
  const out = {};
  if (h && typeof h === "object") {
    for (const [k, v] of Object.entries(h).slice(0, 10)) {
      if (!/^[A-Za-z0-9-]{1,60}$/.test(k) || BAD_HEADERS.has(k.toLowerCase())) continue;
      out[k] = clip(String(v), 500);
    }
  }
  return out;
};
const cleanList = (a, max = 200) =>
  Array.isArray(a) ? [...new Set(a.map((x) => String(x).trim()).filter(Boolean).map((x) => clip(x, 120)))].slice(0, max) : [];
const intIn = (v, lo, hi, dflt) => (Number.isFinite(Number(v)) && v !== "" && v != null ? clamp(Math.round(Number(v)), lo, hi) : dflt);

export class App {
  constructor({ config, store, logger = console }) {
    this.config = config;
    this.store = store;
    this.log = logger;
    this.vault = null;
    this.providers = new Map();
    this.keysByProvider = new Map();
    this.keysById = new Map();
    this.aliases = new Map();
    this.clients = new Map();
    this.clientsByHash = new Map();
    this.clientUse = new Map();
    this.settings = { ...DEFAULT_SETTINGS };
    this.models = new Map();
    this.rr = new Map();
    this.stats = new Stats();
    this.limiter = new Limiter();
    this.adminFails = new Map();
    this.tunnel = { state: "off", url: null, error: null };
    this.localVault = null;
    this.pool = new Pool({
      getKeys: (pid) => this.keysByProvider.get(pid) || [],
      onDisable: (id, reason) => this.disableKey(id, reason).catch((e) => this.log.error("[uaks] could not disable key:", e.message)),
    });
  }

  async init() {
    await this.store.init();
    await this._initVault();
    this.store.onChange(() => this._rebuild());
    this._rebuild();
    return this;
  }

  async _initVault() {
    if (!this.config.masterKey) throw new Error("UAKS_MASTER_KEY is not set.");
    const meta = this.store.get("meta", "vault");
    if (!meta) {
      const salt = Vault.newSalt();
      const v = Vault.derive(this.config.masterKey, salt);
      await this.store.put("meta", "vault", { salt, check: v.seal("uaks-ok", "check"), createdAt: Date.now() });
      this.vault = v;
      return;
    }
    const v = Vault.derive(this.config.masterKey, meta.salt);
    let ok = false;
    try {
      ok = v.open(meta.check, "check") === "uaks-ok";
    } catch {}
    if (!ok) throw new Error(`UAKS_MASTER_KEY does not match the vault stored in ${this.store.status.kind}. Use the master key you created the vault with.`);
    this.vault = v;
  }

  _rebuild() {
    const s = this.store;
    this.providers = new Map(s.list("providers").map((p) => [p.id, p]));
    const keys = s.list("keys").sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
    this.keysById = new Map(keys.map((k) => [k.id, k]));
    this.keysByProvider = new Map();
    for (const k of keys) {
      if (!this.keysByProvider.has(k.providerId)) this.keysByProvider.set(k.providerId, []);
      this.keysByProvider.get(k.providerId).push(k);
    }
    this.aliases = new Map(s.list("aliases").map((a) => [a.id, a]));
    const clients = s.list("clients");
    this.clients = new Map(clients.map((c) => [c.id, c]));
    this.clientsByHash = new Map(clients.map((c) => [c.hash, c]));
    this.settings = { ...DEFAULT_SETTINGS, ...(s.get("settings", "main") || {}) };
  }

  /** a key's ciphertext is bound to its id, provider and base URL. If someone with write access to the store
   *  repoints a provider at another server, decryption fails instead of sending the key there. */
  _aad(keyId, providerId, baseUrl) {
    return `${keyId}|${providerId}|${baseUrl}`;
  }
  secretFor(key) {
    const p = this.providers.get(key.providerId);
    try {
      if (!p) throw new Error("provider missing");
      return this.vault.open(key.sealed, this._aad(key.id, key.providerId, p.baseUrl));
    } catch {
      throw new HttpError(500, "A provider key could not be decrypted. Check UAKS_MASTER_KEY, or the record was changed outside UAKS (for example its base URL).", { type: "api_error", code: "key_undecryptable" });
    }
  }

  // ---------- providers ----------
  async addProvider(input = {}) {
    const preset = PRESETS.find((p) => p.id === input.preset);
    const name = clip(String(input.name || preset?.name || input.id || "").trim(), 60);
    if (!name) throw new HttpError(400, "Give the provider a name.");
    let id = String(input.id || slug(name)).toLowerCase();
    if (!input.id) {
      const base = id || "provider";
      id = base;
      for (let n = 2; this.providers.has(id); n++) id = `${base.slice(0, 28)}-${n}`;
    }
    if (!ID_RE.test(id)) throw new HttpError(400, "Provider id may use lowercase letters, digits and dashes (max 32).");
    if (this.providers.has(id)) throw new HttpError(409, `Provider "${id}" already exists.`);
    const authStyle = ["bearer", "x-api-key", "none"].includes(input.authStyle) ? input.authStyle : preset?.authStyle || "bearer";
    const doc = {
      id,
      name,
      baseUrl: cleanBaseUrl(input.baseUrl || preset?.baseUrl),
      preset: preset?.id || "custom",
      authStyle,
      headers: cleanHeaders(input.headers ?? preset?.headers),
      dropParams: cleanList(input.dropParams ?? preset?.dropParams, 30),
      models: cleanList(input.models),
      enabled: true,
      createdAt: Date.now(),
    };
    await this.store.put("providers", id, doc);
    return doc;
  }
  async updateProvider(id, patch = {}) {
    const cur = this.providers.get(id);
    if (!cur) throw new HttpError(404, `Provider "${id}" not found.`);
    const next = { ...cur };
    if (patch.name != null) next.name = clip(String(patch.name).trim() || cur.name, 60);
    if (patch.baseUrl != null) next.baseUrl = cleanBaseUrl(patch.baseUrl);
    if (patch.authStyle != null && ["bearer", "x-api-key", "none"].includes(patch.authStyle)) next.authStyle = patch.authStyle;
    if (patch.headers != null) next.headers = cleanHeaders(patch.headers);
    if (patch.dropParams != null) next.dropParams = cleanList(patch.dropParams, 30);
    if (patch.models != null) next.models = cleanList(patch.models);
    if (patch.enabled != null) next.enabled = !!patch.enabled;
    if (next.baseUrl !== cur.baseUrl) {
      // keys are bound to the old URL: re-seal them for the new one (keys that cannot be decrypted are left alone)
      for (const k of this.keysByProvider.get(id) || []) {
        try {
          const secret = this.secretFor(k);
          await this.store.put("keys", k.id, { ...k, sealed: this.vault.seal(secret, this._aad(k.id, id, next.baseUrl)) });
        } catch {}
      }
    }
    await this.store.put("providers", id, next);
    return next;
  }
  async deleteProvider(id) {
    if (!this.providers.has(id)) throw new HttpError(404, `Provider "${id}" not found.`);
    for (const k of this.keysByProvider.get(id) || []) await this.store.del("keys", k.id);
    await this.store.del("providers", id);
    this.models.delete(id);
  }

  // ---------- provider keys ----------
  async addKeys(providerId, secrets, label = "") {
    if (!this.providers.has(providerId)) throw new HttpError(404, `Provider "${providerId}" not found.`);
    const baseUrl = this.providers.get(providerId).baseUrl;
    const existing = new Set((this.keysByProvider.get(providerId) || []).map((k) => k.fp));
    const out = { added: 0, duplicates: 0, invalid: 0, ids: [] };
    const base = (this.keysByProvider.get(providerId) || []).length;
    for (const raw of secrets) {
      const secret = String(raw).trim();
      if (!secret) continue;
      if (secret.length < 8 || secret.length > 600 || /\s/.test(secret)) {
        out.invalid++;
        continue;
      }
      const fp = sha256(secret).slice(0, 16);
      if (existing.has(fp)) {
        out.duplicates++;
        continue;
      }
      existing.add(fp);
      const id = "k_" + rid(5);
      await this.store.put("keys", id, {
        id,
        providerId,
        label: clip(String(label).trim() ? (secrets.length > 1 ? `${String(label).trim()} ${out.added + 1}` : String(label).trim()) : `key ${base + out.added + 1}`, 60),
        sealed: this.vault.seal(secret, this._aad(id, providerId, baseUrl)),
        last4: secret.slice(-4),
        fp,
        enabled: true,
        createdAt: Date.now() + out.added,
      });
      out.added++;
      out.ids.push(id);
    }
    return out;
  }
  async updateKey(id, patch = {}) {
    const cur = this.keysById.get(id);
    if (!cur) throw new HttpError(404, "Key not found.");
    const next = { ...cur };
    if (patch.label != null) next.label = clip(String(patch.label).trim() || cur.label, 60);
    if (patch.enabled != null) {
      next.enabled = !!patch.enabled;
      next.disabledReason = next.enabled ? null : patch.reason || "Disabled by you.";
    }
    await this.store.put("keys", id, next);
    if (next.enabled) this.pool.state.delete(id);
    return next;
  }
  async disableKey(id, reason) {
    const k = this.keysById.get(id);
    if (!k || k.enabled === false) return;
    await this.store.put("keys", id, { ...k, enabled: false, disabledReason: reason });
  }
  async deleteKey(id) {
    if (!this.keysById.has(id)) throw new HttpError(404, "Key not found.");
    await this.store.del("keys", id);
    this.pool.state.delete(id);
  }

  // ---------- clients (the keys agents use to call UAKS) ----------
  async createClient({ label, rpm, models } = {}) {
    const key = newClientKey();
    const id = "c_" + rid(4);
    const doc = {
      id,
      label: clip(String(label || "").trim() || "agent", 60),
      hash: sha256(key),
      prefix: key.slice(0, 8),
      enabled: true,
      rpm: intIn(rpm, 0, 100000, 0),
      models: cleanList(models, 30),
      createdAt: Date.now(),
    };
    await this.store.put("clients", id, doc);
    return { client: this.publicClient(doc), key };
  }
  async updateClient(id, patch = {}) {
    const cur = this.clients.get(id);
    if (!cur) throw new HttpError(404, "Client not found.");
    const next = { ...cur };
    if (patch.label != null) next.label = clip(String(patch.label).trim() || cur.label, 60);
    if (patch.enabled != null) next.enabled = !!patch.enabled;
    if (patch.rpm != null) next.rpm = intIn(patch.rpm, 0, 100000, 0);
    if (patch.models != null) next.models = cleanList(patch.models, 30);
    await this.store.put("clients", id, next);
    return this.publicClient(next);
  }
  async deleteClient(id) {
    if (!this.clients.has(id)) throw new HttpError(404, "Client not found.");
    await this.store.del("clients", id);
  }

  // ---------- routes (aliases) ----------
  async putAlias(id, input = {}) {
    if (!ALIAS_RE.test(id)) throw new HttpError(400, "Route name may use letters, digits, dot, dash, colon and underscore (max 64). No slashes.");
    const targets = (Array.isArray(input.targets) ? input.targets : []).slice(0, 12).map((t) => ({
      provider: String(t?.provider || "").trim(),
      model: String(t?.model || "").trim(),
    }));
    if (!targets.length) throw new HttpError(400, "Add at least one target.");
    for (const t of targets) {
      if (!this.providers.has(t.provider)) throw new HttpError(400, `Unknown provider "${t.provider}".`);
      if (!t.model) throw new HttpError(400, "Every target needs a model name.");
    }
    const doc = {
      id,
      targets,
      strategy: input.strategy === "balance" ? "balance" : "fallback",
      description: clip(String(input.description || ""), 200),
      enabled: input.enabled !== false,
      updatedAt: Date.now(),
    };
    await this.store.put("aliases", id, doc);
    return doc;
  }
  async deleteAlias(id) {
    if (!this.aliases.has(id)) throw new HttpError(404, "Route not found.");
    await this.store.del("aliases", id);
  }

  // ---------- settings ----------
  async updateSettings(patch = {}) {
    const s = { ...this.settings };
    if (patch.safety != null) s.safety = cleanSafety(patch.safety);
    if (patch.tools != null) s.tools = cleanTools(patch.tools);
    if (patch.auto != null) {
      s.auto = cleanAuto(patch.auto);
      validateAuto(this, s.auto);
    }
    if (patch.keyStrategy != null) {
      if (!STRATEGIES.includes(patch.keyStrategy)) throw new HttpError(400, "Unknown key strategy.");
      s.keyStrategy = patch.keyStrategy;
    }
    if (patch.maxKeyAttempts != null) s.maxKeyAttempts = intIn(patch.maxKeyAttempts, 1, 10, s.maxKeyAttempts);
    if (patch.firstByteTimeoutMs != null) s.firstByteTimeoutMs = intIn(patch.firstByteTimeoutMs, 1000, 600_000, s.firstByteTimeoutMs);
    if (patch.totalTimeoutMs != null) s.totalTimeoutMs = intIn(patch.totalTimeoutMs, 5000, 1_800_000, s.totalTimeoutMs);
    if (patch.streamKeepAliveSeconds != null) s.streamKeepAliveSeconds = intIn(patch.streamKeepAliveSeconds, 0, 120, s.streamKeepAliveSeconds);
    if (patch.fallbackAlias != null) {
      const a = String(patch.fallbackAlias).trim();
      if (a && !this.aliases.has(a)) throw new HttpError(400, `Route "${a}" does not exist.`);
      s.fallbackAlias = a;
    }
    if (patch.cors != null) s.cors = clip(String(patch.cors).trim() || "*", 300);
    await this.store.put("settings", "main", s);
    return s;
  }

  // ---------- auth ----------
  authenticate(req) {
    const h = req.headers;
    let tok = "";
    const a = h.authorization;
    if (a && /^bearer\s+/i.test(a)) tok = a.replace(/^bearer\s+/i, "").trim();
    else if (h["x-api-key"]) tok = String(h["x-api-key"]).trim();
    if (!tok) {
      throw new HttpError(401, "Missing API key. Send `Authorization: Bearer <your horrorxUAKS client key>`.", {
        type: "authentication_error",
        code: "missing_api_key",
      });
    }
    const c = this.clientsByHash.get(sha256(tok));
    if (!c || c.enabled === false) {
      throw new HttpError(401, "Invalid API key.", { type: "authentication_error", code: "invalid_api_key" });
    }
    const wait = this.limiter.check(c.id, c.rpm);
    if (wait) {
      throw new HttpError(429, `This client key is limited to ${c.rpm} requests per minute.`, {
        type: "rate_limit_error",
        code: "client_rate_limited",
        headers: { "retry-after": String(Math.ceil(wait / 1000)) },
      });
    }
    const u = this.clientUse.get(c.id) || { uses: 0, lastUsedAt: 0 };
    u.uses++;
    u.lastUsedAt = Date.now();
    this.clientUse.set(c.id, u);
    return c;
  }

  checkAdmin(req) {
    const ip = String(req.headers["cf-connecting-ip"] || req.socket.remoteAddress || "?");
    const f = this.adminFails.get(ip);
    if (f && f.until > Date.now()) {
      throw new HttpError(429, "Too many wrong admin tokens. Wait a few minutes.", { headers: { "retry-after": String(Math.ceil((f.until - Date.now()) / 1000)) } });
    }
    const h = req.headers;
    let tok = "";
    if (h.authorization && /^bearer\s+/i.test(h.authorization)) tok = h.authorization.replace(/^bearer\s+/i, "").trim();
    else if (h["x-admin-token"]) tok = String(h["x-admin-token"]).trim();
    if (!tok || !safeEqual(tok, this.config.adminToken)) {
      const n = (f?.n || 0) + 1;
      this.adminFails.set(ip, { n, until: n >= 8 ? Date.now() + 5 * 60_000 : 0 });
      throw new HttpError(401, "Wrong admin token.", { type: "authentication_error", code: "bad_admin_token" });
    }
    this.adminFails.delete(ip);
  }

  // ---------- views (never include secrets) ----------
  publicKey(k) {
    const info = this.pool.info(k.id);
    const state = k.enabled === false ? "disabled" : info.coolingUntil ? "cooling" : "active";
    return {
      id: k.id,
      providerId: k.providerId,
      label: k.label,
      last4: k.last4,
      enabled: k.enabled !== false,
      disabledReason: k.disabledReason || null,
      state,
      coolingUntil: info.coolingUntil,
      coolingModels: info.cooling.map((c) => c.model),
      uses: info.uses,
      errors: info.errors,
      lastUsedAt: info.lastUsedAt,
      lastError: info.lastError,
      lastStatus: info.lastStatus,
    };
  }
  publicClient(c) {
    const u = this.clientUse.get(c.id);
    return { id: c.id, label: c.label, prefix: c.prefix, enabled: c.enabled !== false, rpm: c.rpm || 0, models: c.models || [], createdAt: c.createdAt, uses: u?.uses || 0, lastUsedAt: u?.lastUsedAt || 0 };
  }
  publicState() {
    const providers = [...this.providers.values()]
      .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0))
      .map((p) => {
        const m = this.models.get(p.id);
        return {
          ...p,
          keys: (this.keysByProvider.get(p.id) || []).map((k) => this.publicKey(k)),
          fetchedModels: m?.ids?.slice(0, 400) || [],
          modelsFetchedAt: m?.at || 0,
        };
      });
    const instances = this.store
      .list("meta")
      .filter((d) => d.instance)
      .map((d) => ({ instance: d.instance, url: d.url, at: d.at }));
    return {
      version: VERSION,
      instance: this.config.instance,
      now: Date.now(),
      store: { ...this.store.describe(), namespace: this.config.namespace },
      tunnel: { ...this.tunnel },
      instances,
      localVault: this.localVault,
      localUrl: `http://127.0.0.1:${this.config.port}`,
      settings: this.settings,
      providers,
      aliases: [...this.aliases.values()].sort((a, b) => a.id.localeCompare(b.id)),
      clients: [...this.clients.values()].sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0)).map((c) => this.publicClient(c)),
      presets: PRESETS,
      presetGroups: GROUPS,
      presetsCheckedOn: CHECKED_ON,
      totals: this.stats.total,
    };
  }

  // ---------- upstream helpers ----------
  _authHeaders(p, secret) {
    const h = { "user-agent": `horrorx-uaks/${VERSION}`, accept: "application/json", ...(p.headers || {}) };
    if (isAnthropicNative(p.baseUrl)) Object.assign(h, { "x-api-key": secret, "anthropic-version": "2023-06-01" });
    else if (p.authStyle === "x-api-key") h["x-api-key"] = secret;
    else if (p.authStyle !== "none") h.authorization = `Bearer ${secret}`;
    return h;
  }
  _anyKey(providerId, modelHint = "*") {
    const p = this.providers.get(providerId);
    if (!p) throw new HttpError(404, `Provider "${providerId}" not found.`);
    if (p.authStyle === "none") return { p, key: null, secret: "" };
    const key = this.pool.pick(providerId, modelHint)[0] || (this.keysByProvider.get(providerId) || []).find((k) => k.enabled !== false);
    if (!key) throw new HttpError(400, "Add a key to this provider first.");
    return { p, key, secret: this.secretFor(key) };
  }

  /** asks the provider which models it serves (GET /models) and remembers the answer */
  async refreshModels(providerId) {
    const { p, secret } = this._anyKey(providerId);
    const res = await fetch(p.baseUrl + "/models", { headers: this._authHeaders(p, secret), signal: AbortSignal.timeout(15_000) });
    if (!res.ok) throw new HttpError(502, `The provider answered HTTP ${res.status} for its model list.`);
    const j = await res.json().catch(() => null);
    const arr = Array.isArray(j) ? j : j?.data || j?.models || [];
    const ids = arr.map((m) => (typeof m === "string" ? m : m?.id || m?.name)).filter(Boolean).map(String);
    const ctx = {};
    for (const m of arr) {
      const n = Number(m?.context_length || m?.context_window || m?.max_context_length || m?.inputTokenLimit);
      if (m?.id && n > 0) ctx[m.id] = n;
    }
    const entry = { at: Date.now(), ids: [...new Set(ids)].sort().slice(0, 2000), ctx };
    this.models.set(providerId, entry);
    return entry;
  }

  /** a cheap live check of one key: GET /models */
  async testKey(keyId) {
    const key = this.keysById.get(keyId);
    if (!key) throw new HttpError(404, "Key not found.");
    const p = this.providers.get(key.providerId);
    const t0 = Date.now();
    try {
      const secret = this.secretFor(key);
      const res = await fetch(p.baseUrl + "/models", { headers: this._authHeaders(p, secret), signal: AbortSignal.timeout(15_000) });
      const ms = Date.now() - t0;
      if (res.ok) return { ok: true, status: res.status, ms, message: "The key works." };
      if (res.status === 401) {
        await this.disableKey(keyId, "Rejected by the provider (HTTP 401). The key looks invalid or revoked.");
        return { ok: false, status: 401, ms, message: "The provider rejected this key, so it was disabled." };
      }
      if (res.status === 429) return { ok: true, status: 429, ms, message: "The key is valid but currently rate limited." };
      if (res.status === 403) return { ok: false, status: 403, ms, message: "The provider refused access (HTTP 403). Check the key's permissions." };
      if (res.status === 404 || res.status === 405) return { ok: true, status: res.status, ms, message: "The provider is reachable. It has no model list endpoint, so the key itself is untested." };
      return { ok: false, status: res.status, ms, message: `The provider answered HTTP ${res.status}.` };
    } catch (e) {
      if (e.code === "key_undecryptable") return { ok: false, status: 0, ms: Date.now() - t0, message: e.message };
      return { ok: false, status: 0, ms: Date.now() - t0, message: `Could not reach the provider: ${e.cause?.code || e.message}` };
    }
  }

  /** Looks for keys on this machine that are not in Firebase yet. Only meaningful when Firebase is the store. */
  async refreshLocalVault() {
    if (this.store.status.kind !== "firestore") {
      this.localVault = null;
      return null;
    }
    const { inspectLocalVault } = await import("./migrate.js");
    const info = await inspectLocalVault(this.config, this);
    this.localVault = info.found ? { found: true, error: info.error || null, counts: info.counts, missing: info.missing || null, source: info.source || null } : { found: false };
    return this.localVault;
  }

  /** Imports this machine's local vault into Firebase. With auto, it only runs when Firebase is still empty. */
  async syncLocalVault({ auto = false, overwrite = false } = {}) {
    if (this.store.status.kind !== "firestore") return { applicable: false };
    const { importLocalVault, cloudIsEmpty } = await import("./migrate.js");
    if (auto && !cloudIsEmpty(this)) {
      await this.refreshLocalVault();
      return { applicable: true, ran: false, reason: "Firebase already has data", localVault: this.localVault };
    }
    const r = await importLocalVault({ config: this.config, to: this, overwrite });
    await this.refreshLocalVault();
    return { applicable: true, ran: r.found && !r.error, ...r, localVault: this.localVault };
  }

  /** Proves where the keys live. For Firebase: reads the documents back from the servers, checks every key is
   *  ciphertext that decrypts with the master key, and that no plain key appears anywhere in the cloud copy. */
  async verifyStorage() {
    const v = await this.store.verify();
    const local = { providers: this.providers.size, keys: this.keysById.size, clients: this.clients.size, aliases: this.aliases.size };
    if (v.kind !== "firestore") {
      return {
        ok: false, inFirebase: false, kind: v.kind, counts: local, keys: [], problems: [],
        message: `Your keys are stored only on this computer (${v.file}). They are NOT in Firebase.`,
        howTo: "Set up Firebase (docs/GUIDE.md, section 7), start UAKS with it, then run: node bin/uaks.js migrate",
      };
    }
    const problems = [];
    const cloud = v.cloud;
    const dump = JSON.stringify(cloud);
    const keys = Object.values(cloud.keys).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0)).map((k) => {
      const prov = cloud.providers[k.providerId];
      const row = { id: k.id, providerId: k.providerId, label: k.label, last4: k.last4, path: `${v.collectionPrefix}_keys/${k.id}`, enabled: k.enabled !== false, encrypted: /^v1:/.test(String(k.sealed || "")), decrypts: false, plaintextInCloud: false };
      try {
        const secret = this.vault.open(k.sealed, this._aad(k.id, k.providerId, prov?.baseUrl));
        row.decrypts = true;
        row.plaintextInCloud = dump.includes(secret);
      } catch {}
      if (!row.encrypted) problems.push(`Key ${k.label} (${k.id}) is not stored as ciphertext.`);
      else if (!row.decrypts) problems.push(`Key ${k.label} (${k.id}) cannot be decrypted with this master key, or its provider's base URL was changed outside UAKS.`);
      if (row.plaintextInCloud) problems.push(`A plain-text copy of key ${k.label} (${k.id}) was found in Firebase.`);
      return row;
    });
    for (const id of this.keysById.keys()) if (!cloud.keys[id]) problems.push(`Key ${id} is known on this machine but missing in Firebase.`);
    if (!v.probe.ok) problems.unshift(`Could not write and read back a test document in Firebase${v.probe.error ? `: ${v.probe.error}` : "."}`);
    const counts = { providers: Object.keys(cloud.providers).length, keys: keys.length, clients: Object.keys(cloud.clients).length, aliases: Object.keys(cloud.aliases).length };
    const ok = problems.length === 0;
    return {
      ok, inFirebase: true, kind: "firestore", projectId: v.projectId, namespace: v.namespace, collection: `${v.collectionPrefix}_keys`,
      probe: v.probe, counts, keys, problems,
      message: ok
        ? `${keys.length} provider ${keys.length === 1 ? "key is" : "keys are"} stored in Firebase project ${v.projectId || "(default)"}, encrypted, and decrypt with your master key.`
        : problems[0],
      console: `Firebase console > Firestore Database > Data > ${v.collectionPrefix}_keys`,
    };
  }

  setTunnel(info) {
    this.tunnel = { ...this.tunnel, ...info };
    if (this.store.status.kind === "firestore" && info.url) {
      this.store
        .put("meta", `instance-${slug(this.config.instance) || "default"}`, { instance: this.config.instance, url: info.url, at: Date.now() })
        .catch(() => {});
    }
  }

  async close() {
    await this.store.close();
  }
}

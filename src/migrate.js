import fs from "node:fs";
import path from "node:path";
import { App } from "./app.js";
import { FileStore } from "./store/file.js";

const quiet = { error() {}, log() {} };

/** Copies a local vault into a Firebase vault. Provider keys are decrypted with the source master key and
 *  re-sealed for the destination, so the two sides may even use different master keys. Nothing is overwritten by default. */
export async function migrate({ from, to, overwrite = false }) {
  const out = { providers: 0, keys: 0, clients: 0, aliases: 0, settings: 0, skipped: 0, failed: [] };
  for (const p of [...from.providers.values()]) {
    if (to.providers.has(p.id) && !overwrite) {
      out.skipped++;
      continue;
    }
    await to.store.put("providers", p.id, p);
    out.providers++;
  }
  for (const k of [...from.keysById.values()]) {
    const prov = to.providers.get(k.providerId);
    const same = (to.keysByProvider.get(k.providerId) || []).some((x) => x.fp && x.fp === k.fp);
    if (!prov || ((to.keysById.has(k.id) || same) && !overwrite)) {
      if (!prov) out.failed.push({ id: k.id, reason: `provider ${k.providerId} is missing in the destination` });
      else out.skipped++;
      continue;
    }
    let secret;
    try {
      secret = from.secretFor(k);
    } catch (e) {
      out.failed.push({ id: k.id, reason: e.message });
      continue;
    }
    await to.store.put("keys", k.id, { ...k, sealed: to.vault.seal(secret, to._aad(k.id, k.providerId, prov.baseUrl)) });
    out.keys++;
  }
  for (const [section, field] of [["clients", "clients"], ["aliases", "aliases"]]) {
    for (const d of from.store.list(section)) {
      if (to.store.get(section, d.id) && !overwrite) {
        out.skipped++;
        continue;
      }
      await to.store.put(section, d.id, d);
      out[field]++;
    }
  }
  const st = from.store.get("settings", "main");
  if (st && (!to.store.get("settings", "main") || overwrite)) {
    await to.store.put("settings", "main", st);
    out.settings++;
  }
  return out;
}

export const cloudIsEmpty = (to) => to.providers.size === 0 && to.keysById.size === 0 && to.clients.size === 0 && to.aliases.size === 0;

/** What the local vault holds that the destination does not have yet. */
export function missingIn(from, to) {
  const m = { providers: 0, keys: 0, clients: 0, aliases: 0 };
  for (const p of from.providers.values()) if (!to.providers.has(p.id)) m.providers++;
  for (const k of from.keysById.values()) {
    const same = to.keysById.has(k.id) || (to.keysByProvider.get(k.providerId) || []).some((x) => x.fp && x.fp === k.fp);
    if (!same) m.keys++;
  }
  for (const c of from.store.list("clients")) if (!to.store.get("clients", c.id)) m.clients++;
  for (const a of from.store.list("aliases")) if (!to.store.get("aliases", a.id)) m.aliases++;
  m.total = m.providers + m.keys + m.clients + m.aliases;
  return m;
}

/**
 * Opens the vault that lives in this machine's data folder (the one used before Firebase was switched on),
 * trying the master keys that could have created it. Never writes to it.
 * Returns { found:false }, { found:true, error, counts }, or { found:true, app, counts, source }.
 */
export async function openLocalVault(config) {
  const file = path.join(config.dataDir, "vault.json");
  let data;
  try {
    data = JSON.parse(fs.readFileSync(file, "utf8")).data || {};
  } catch (e) {
    return e.code === "ENOENT" ? { found: false } : { found: true, error: `The local vault ${file} could not be read: ${e.message}`, counts: null };
  }
  if (!data.meta?.vault) return { found: false };
  const counts = { providers: Object.keys(data.providers || {}).length, keys: Object.keys(data.keys || {}).length, clients: Object.keys(data.clients || {}).length, aliases: Object.keys(data.aliases || {}).length };
  if (!counts.providers && !counts.keys && !counts.clients && !counts.aliases) return { found: false };
  let fileKey = "";
  try {
    fileKey = fs.readFileSync(path.join(config.dataDir, "master.key"), "utf8").trim();
  } catch {}
  const candidates = [
    ["UAKS_LOCAL_MASTER_KEY", process.env.UAKS_LOCAL_MASTER_KEY || ""],
    ["the master.key file in the data folder", fileKey],
    ["UAKS_MASTER_KEY", config.masterKey || ""],
  ].filter(([, v]) => v);
  const tried = new Set();
  for (const [source, key] of candidates) {
    if (tried.has(key)) continue;
    tried.add(key);
    const app = new App({ config: { ...config, store: "file", masterKey: key }, store: new FileStore({ dir: config.dataDir, watch: false }), logger: quiet });
    try {
      await app.init();
      return { found: true, app, counts, source };
    } catch {
      await app.close().catch(() => {});
    }
  }
  return { found: true, error: "The local vault could not be unlocked with UAKS_MASTER_KEY or the master.key file. If it was created with another master key, set UAKS_LOCAL_MASTER_KEY to that key.", counts };
}

/** What is on this machine that is not in Firebase yet (no changes made). */
export async function inspectLocalVault(config, to) {
  const local = await openLocalVault(config);
  if (!local.found) return { found: false };
  if (local.error) return { found: true, error: local.error, counts: local.counts };
  try {
    return { found: true, counts: local.counts, source: local.source, missing: missingIn(local.app, to) };
  } finally {
    await local.app.close();
  }
}

/** Copies the local vault into the destination. Existing items are skipped unless overwrite is set. */
export async function importLocalVault({ config, to, overwrite = false }) {
  const local = await openLocalVault(config);
  if (!local.found) return { found: false };
  if (local.error) return { found: true, error: local.error, counts: local.counts };
  try {
    const result = await migrate({ from: local.app, to, overwrite });
    return { found: true, counts: local.counts, source: local.source, result };
  } finally {
    await local.app.close();
  }
}

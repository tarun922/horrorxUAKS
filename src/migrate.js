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

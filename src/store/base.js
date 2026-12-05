export const SECTIONS = ["providers", "keys", "clients", "aliases", "settings", "meta"];

/** In-memory snapshot of everything, kept fresh by the concrete store. Reads are synchronous; writes go through. */
export class CachedStore {
  constructor() {
    this.data = Object.fromEntries(SECTIONS.map((s) => [s, {}]));
    this.listeners = new Set();
    this.status = { kind: this.constructor.kind || "store", state: "starting", lastSyncAt: null, error: null };
  }
  onChange(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  emit(section) {
    for (const fn of this.listeners) {
      try {
        fn(section);
      } catch (e) {
        console.error("[uaks] store listener failed:", e);
      }
    }
  }
  get(section, id) {
    return this.data[section]?.[id];
  }
  list(section) {
    return Object.values(this.data[section] || {});
  }
  async patch(section, id, partial) {
    const cur = this.get(section, id);
    if (!cur) throw new Error(`${section}/${id} does not exist`);
    return this.put(section, id, { ...cur, ...partial });
  }
  describe() {
    return { ...this.status };
  }
  async close() {}
}

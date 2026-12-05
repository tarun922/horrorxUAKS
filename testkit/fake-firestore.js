/** A tiny in-memory stand-in for Firestore: collections, set/delete and live snapshots. */
export class FakeCloud {
  constructor() {
    this.cols = new Map();
    this.listeners = new Map();
    this.dropWrites = false;
  }
  firestore() {
    const cloud = this;
    return {
      collection(name) {
        return {
          doc: (id) => ({
            async set(data) {
              if (cloud.dropWrites) return; // simulates a write the server never stored
              cloud._set(name, id, JSON.parse(JSON.stringify(data)));
            },
            async get() {
              const data = cloud.cols.get(name)?.get(id);
              return { exists: data !== undefined, id, data: () => data };
            },
            async delete() {
              cloud._del(name, id);
            },
          }),
          async get() {
            const col = cloud.cols.get(name) || new Map();
            return { docs: [...col].map(([id, data]) => ({ id, data: () => data })) };
          },
          onSnapshot(cb) {
            const l = { cb };
            if (!cloud.listeners.has(name)) cloud.listeners.set(name, new Set());
            cloud.listeners.get(name).add(l);
            const docs = [...(cloud.cols.get(name) || new Map())].map(([id, data]) => ({ type: "added", doc: { id, data: () => data } }));
            queueMicrotask(() => cb({ docChanges: () => docs }));
            return () => cloud.listeners.get(name).delete(l);
          },
        };
      },
    };
  }
  _col(name) {
    if (!this.cols.has(name)) this.cols.set(name, new Map());
    return this.cols.get(name);
  }
  _set(name, id, data) {
    const col = this._col(name);
    const type = col.has(id) ? "modified" : "added";
    col.set(id, data);
    this._notify(name, [{ type, doc: { id, data: () => data } }]);
  }
  _del(name, id) {
    this._col(name).delete(id);
    this._notify(name, [{ type: "removed", doc: { id, data: () => ({}) } }]);
  }
  _notify(name, changes) {
    for (const l of this.listeners.get(name) || []) queueMicrotask(() => l.cb({ docChanges: () => changes }));
  }
  dump() {
    return JSON.stringify([...this.cols].map(([k, v]) => [k, [...v]]));
  }
}

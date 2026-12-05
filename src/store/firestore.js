import fs from "node:fs";
import { CachedStore, SECTIONS } from "./base.js";
import { rid } from "../util.js";

/**
 * Firebase / Firestore store. Every machine that points at the same Firebase project and namespace shares one
 * live configuration. Only ciphertext is stored: provider keys are sealed with UAKS_MASTER_KEY before they leave the process.
 */
export class FirestoreStore extends CachedStore {
  static kind = "firestore";
  constructor({ namespace = "default", firestore = null, credentials = "", credentialsB64 = "", projectId = "", initTimeoutMs = 20_000, verifyWrites = true } = {}) {
    super();
    this.status.kind = "firestore";
    this.namespace = namespace;
    this.fs = firestore; // injectable for tests
    this.credentials = credentials;
    this.credentialsB64 = credentialsB64;
    this.projectId = projectId;
    this.initTimeoutMs = initTimeoutMs;
    this.verifyWrites = verifyWrites;
    this.unsubs = [];
  }
  get prefix() {
    return `uaks_${this.namespace}`;
  }
  async _connect() {
    let appMod, fsMod;
    try {
      appMod = await import("firebase-admin/app");
      fsMod = await import("firebase-admin/firestore");
    } catch {
      throw new Error("Firebase sync needs the firebase-admin package. Run: npm install firebase-admin");
    }
    let cred = null;
    if (this.credentialsB64) cred = JSON.parse(Buffer.from(this.credentialsB64, "base64").toString("utf8"));
    else if (this.credentials) cred = JSON.parse(fs.readFileSync(this.credentials, "utf8"));
    const opts = {};
    if (cred) opts.credential = appMod.cert(cred);
    else if (!process.env.FIRESTORE_EMULATOR_HOST) opts.credential = appMod.applicationDefault();
    const projectId = this.projectId || cred?.project_id || process.env.GCLOUD_PROJECT || "demo-uaks";
    opts.projectId = projectId;
    this.status.projectId = projectId;
    const app = appMod.initializeApp(opts, "uaks-" + rid(3));
    this.app = app;
    return fsMod.getFirestore(app);
  }
  async init() {
    if (!this.fs) this.fs = await this._connect();
    let timer;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(
        () => reject(new Error(`Could not reach Firebase within ${Math.round(this.initTimeoutMs / 1000)} s. Check the internet connection, the project id, and that Firestore is enabled for the project.`)),
        this.initTimeoutMs
      );
    });
    try {
      await Promise.race([Promise.all(SECTIONS.map((s) => this._listen(s))), timeout]);
    } catch (e) {
      await this.close();
      throw e;
    } finally {
      clearTimeout(timer);
    }
    this.status.state = "ready";
  }
  _listen(section) {
    return new Promise((resolve, reject) => {
      let first = true;
      const unsub = this.fs.collection(`${this.prefix}_${section}`).onSnapshot(
        (snap) => {
          for (const ch of snap.docChanges()) {
            if (ch.type === "removed") delete this.data[section][ch.doc.id];
            else this.data[section][ch.doc.id] = ch.doc.data();
          }
          this.status.lastSyncAt = Date.now();
          this.status.error = null;
          if (this.status.state === "error") this.status.state = "ready";
          this.emit(section);
          if (first) {
            first = false;
            resolve();
          }
        },
        (err) => {
          this.status.state = "error";
          this.status.error = err.message;
          if (first) {
            first = false;
            reject(new Error(`Firebase: ${err.message}`));
          }
        }
      );
      this.unsubs.push(unsub);
    });
  }
  _doc(section, id) {
    return this.fs.collection(`${this.prefix}_${section}`).doc(id);
  }
  async put(section, id, doc) {
    const clean = JSON.parse(JSON.stringify(doc)); // Firestore rejects undefined
    const ref = this._doc(section, id);
    await ref.set(clean);
    if (this.verifyWrites && typeof ref.get === "function") {
      // never claim "saved" until the server can hand the document back
      const snap = await ref.get();
      const back = snap.exists ? snap.data() : null;
      if (!back || (clean.sealed !== undefined && back.sealed !== clean.sealed)) {
        throw new Error(`Firebase did not confirm the write to ${this.prefix}_${section}/${id}. Nothing was saved.`);
      }
    }
    this.data[section][id] = clean;
    this.emit(section);
  }
  async del(section, id) {
    await this._doc(section, id).delete();
    delete this.data[section][id];
    this.emit(section);
  }
  /** reads everything straight from the Firebase servers (not from the local cache) and does a write/read/delete round trip */
  async verify() {
    const t0 = Date.now();
    const probe = this.fs.collection(`${this.prefix}_probe`).doc("p_" + rid(4));
    let probeOk = false;
    let probeError = null;
    try {
      await probe.set({ t: Date.now() });
      probeOk = !!(await probe.get()).exists;
      await probe.delete();
    } catch (e) {
      probeError = e.message;
    }
    const probeMs = Date.now() - t0;
    const cloud = {};
    for (const sec of SECTIONS) {
      const snap = await this.fs.collection(`${this.prefix}_${sec}`).get();
      cloud[sec] = Object.fromEntries(snap.docs.map((d) => [d.id, d.data()]));
    }
    return { kind: "firestore", projectId: this.status.projectId || null, namespace: this.namespace, collectionPrefix: this.prefix, probe: { ok: probeOk, ms: probeMs, error: probeError }, cloud };
  }
  async close() {
    for (const u of this.unsubs) {
      try {
        u();
      } catch {}
    }
    try {
      await this.app?.delete?.();
    } catch {}
  }
}

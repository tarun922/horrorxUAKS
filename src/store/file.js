import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { CachedStore, SECTIONS } from "./base.js";

/** Local store: one JSON file (secrets inside are already encrypted). Picks up edits made by another process, e.g. the CLI. */
export class FileStore extends CachedStore {
  static kind = "file";
  constructor({ dir, watch = true }) {
    super();
    this.watchFile = watch;
    this.status.kind = "file";
    this.dir = dir;
    this.file = path.join(dir, "vault.json");
    this.sig = "";
  }
  async init() {
    fs.mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    this._load();
    if (this.watchFile) {
      fs.watchFile(this.file, { interval: 1000, persistent: false }, () => {
        if (this._diskSig() !== this.sig) {
          try {
            this._load();
          } catch (e) {
            // keep the last good copy; another program may still be writing the file
            this.status.error = e.message;
            console.error("[uaks]", e.message);
            return;
          }
          this.status.error = null;
          for (const s of SECTIONS) this.emit(s);
        }
      });
    }
    this.status.state = "ready";
  }
  _diskSig() {
    try {
      return crypto.createHash("sha1").update(fs.readFileSync(this.file)).digest("hex");
    } catch {
      return "";
    }
  }
  _load() {
    let d = {};
    try {
      const raw = fs.readFileSync(this.file, "utf8");
      d = JSON.parse(raw).data || {};
      this.sig = crypto.createHash("sha1").update(raw).digest("hex");
    } catch (e) {
      if (e.code !== "ENOENT") throw new Error(`Cannot read ${this.file}: ${e.message}`);
    }
    for (const s of SECTIONS) this.data[s] = d[s] || {};
    this.status.lastSyncAt = Date.now();
  }
  _save() {
    const raw = JSON.stringify({ version: 1, data: this.data }, null, 1);
    const tmp = this.file + `.${process.pid}.tmp`;
    fs.writeFileSync(tmp, raw, { mode: 0o600 });
    fs.renameSync(tmp, this.file);
    this.sig = crypto.createHash("sha1").update(raw).digest("hex");
    this.status.lastSyncAt = Date.now();
  }
  async put(section, id, doc) {
    this._load(); // merge with anything another process wrote since
    this.data[section][id] = JSON.parse(JSON.stringify(doc));
    this._save();
    this.emit(section);
  }
  async del(section, id) {
    this._load();
    delete this.data[section][id];
    this._save();
    this.emit(section);
  }
  async verify() {
    return { kind: "file", file: this.file, cloud: null };
  }
  async close() {
    fs.unwatchFile(this.file);
  }
}

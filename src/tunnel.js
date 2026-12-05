import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const exe = process.platform === "win32" ? ".exe" : "";

export function findCloudflared(config) {
  const cands = [];
  if (config.tunnel.bin) cands.push(config.tunnel.bin);
  cands.push(path.join(config.dataDir, "bin", "cloudflared" + exe));
  for (const dir of (process.env.PATH || "").split(path.delimiter)) if (dir) cands.push(path.join(dir, "cloudflared" + exe));
  return cands.find((c) => {
    try {
      return fs.statSync(c).isFile();
    } catch {
      return false;
    }
  }) || null;
}

/** downloads the official cloudflared binary from GitHub releases (Linux and Windows; macOS users: `brew install cloudflared`) */
export async function installCloudflared(config) {
  const arch = process.arch;
  let asset = null;
  if (process.platform === "linux") asset = arch === "arm64" ? "cloudflared-linux-arm64" : arch === "arm" ? "cloudflared-linux-arm" : "cloudflared-linux-amd64";
  else if (process.platform === "win32") asset = "cloudflared-windows-amd64.exe";
  if (!asset) throw new Error("Automatic install supports Linux and Windows. On macOS run: brew install cloudflared");
  const url = `https://github.com/cloudflare/cloudflared/releases/latest/download/${asset}`;
  const res = await fetch(url, { redirect: "follow" });
  if (!res.ok) throw new Error(`Download failed: HTTP ${res.status} from ${url}`);
  const dir = path.join(config.dataDir, "bin");
  fs.mkdirSync(dir, { recursive: true });
  const dest = path.join(dir, "cloudflared" + exe);
  fs.writeFileSync(dest, Buffer.from(await res.arrayBuffer()), { mode: 0o755 });
  const v = spawnSync(dest, ["--version"], { encoding: "utf8" });
  if (v.status !== 0) throw new Error("The downloaded cloudflared does not run on this machine.");
  return { path: dest, version: (v.stdout || "").trim() };
}

/** keeps `cloudflared` running and reports the public URL. Quick tunnels get a new URL each start;
 *  a named tunnel (UAKS_TUNNEL_TOKEN + UAKS_PUBLIC_URL) keeps a stable one. */
export class Tunnel {
  constructor({ bin, port, token = "", publicUrl = "", onUpdate = () => {}, log = console }) {
    Object.assign(this, { bin, port, token, publicUrl, onUpdate, log });
    this.child = null;
    this.stopped = false;
    this.backoff = 2000;
  }
  start() {
    this.stopped = false;
    this._spawn();
  }
  _spawn() {
    const named = !!this.token;
    const args = named ? ["tunnel", "--no-autoupdate", "run"] : ["tunnel", "--no-autoupdate", "--url", `http://127.0.0.1:${this.port}`];
    const env = { ...process.env };
    if (named) env.TUNNEL_TOKEN = this.token;
    this.onUpdate({ state: "starting", url: named ? this.publicUrl || null : null, error: null });
    let child;
    try {
      child = spawn(this.bin, args, { env, stdio: ["ignore", "pipe", "pipe"] });
    } catch (e) {
      this.onUpdate({ state: "error", error: e.message });
      return;
    }
    this.child = child;
    const onData = (buf) => {
      const text = buf.toString("utf8");
      if (!named) {
        const m = text.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
        if (m) {
          this.backoff = 2000;
          this.onUpdate({ state: "connected", url: m[0], error: null });
        }
      } else if (/Registered tunnel connection/i.test(text)) {
        this.backoff = 2000;
        this.onUpdate({ state: "connected", url: this.publicUrl || null, error: null });
      }
      if (/error|failed|unauthorized/i.test(text) && !/Registered tunnel/i.test(text)) this.lastLine = text.split("\n").find((l) => /error|failed|unauthorized/i.test(l));
    };
    child.stdout.on("data", onData);
    child.stderr.on("data", onData);
    child.on("error", (e) => this.onUpdate({ state: "error", error: e.message }));
    child.on("exit", (code) => {
      this.child = null;
      if (this.stopped) return this.onUpdate({ state: "off", url: null, error: null });
      this.onUpdate({ state: "restarting", url: null, error: this.lastLine ? this.lastLine.trim().slice(0, 200) : `cloudflared exited with code ${code}` });
      setTimeout(() => !this.stopped && this._spawn(), this.backoff).unref();
      this.backoff = Math.min(this.backoff * 2, 30_000);
    });
  }
  stop() {
    this.stopped = true;
    this.child?.kill();
  }
}

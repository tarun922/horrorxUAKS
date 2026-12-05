import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { newSecret } from "./crypto.js";

export function loadEnvFile(file, env = process.env) {
  let text;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch {
    return false;
  }
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const i = line.indexOf("=");
    if (i < 1) continue;
    const k = line.slice(0, i).trim();
    let v = line.slice(i + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    if (env[k] === undefined && v !== "") env[k] = v;
  }
  return true;
}

export function loadConfig(env = process.env) {
  const dataDir = env.UAKS_DATA_DIR || path.join(os.homedir(), ".horrorx-uaks");
  const hasFirebase = !!(env.UAKS_FIREBASE_CREDENTIALS || env.UAKS_FIREBASE_CREDENTIALS_B64 || env.FIRESTORE_EMULATOR_HOST);
  return {
    port: Number(env.UAKS_PORT) || 8787,
    host: env.UAKS_HOST || "127.0.0.1",
    dataDir,
    masterKey: env.UAKS_MASTER_KEY || "",
    adminToken: env.UAKS_ADMIN_TOKEN || "",
    store: (env.UAKS_STORE || (hasFirebase ? "firestore" : "file")).toLowerCase(),
    namespace: (env.UAKS_NAMESPACE || "default").replace(/[^a-zA-Z0-9_-]/g, "_"),
    firebase: {
      credentials: env.UAKS_FIREBASE_CREDENTIALS || "",
      credentialsB64: env.UAKS_FIREBASE_CREDENTIALS_B64 || "",
      projectId: env.UAKS_FIREBASE_PROJECT_ID || "",
    },
    tunnel: {
      enabled: env.UAKS_TUNNEL === "1" || env.UAKS_TUNNEL === "true",
      token: env.UAKS_TUNNEL_TOKEN || "",
      publicUrl: (env.UAKS_PUBLIC_URL || "").replace(/\/+$/, ""),
      bin: env.UAKS_CLOUDFLARED || "",
    },
    adminViaTunnel: env.UAKS_ADMIN_VIA_TUNNEL === "1",
    requireFirebase: env.UAKS_REQUIRE_FIREBASE === "1",
    instance: env.UAKS_INSTANCE || os.hostname(),
    maxBodyBytes: 25 * 1024 * 1024,
  };
}

/** Makes a first run work with zero setup: local-only mode creates its own master key and admin token. */
export function bootstrap(config) {
  const created = {};
  if (config.requireFirebase && config.store !== "firestore") {
    throw new Error("UAKS_REQUIRE_FIREBASE=1 is set, but Firebase is not configured, so keys would only be stored on this computer. Set UAKS_FIREBASE_CREDENTIALS (see docs/GUIDE.md, section 7).");
  }
  fs.mkdirSync(config.dataDir, { recursive: true, mode: 0o700 });
  const readOrCreate = (name) => {
    const f = path.join(config.dataDir, name);
    try {
      return fs.readFileSync(f, "utf8").trim();
    } catch {}
    const v = newSecret();
    fs.writeFileSync(f, v + "\n", { mode: 0o600 });
    created[name] = f;
    return v;
  };
  if (!config.masterKey) {
    if (config.store === "firestore") {
      throw new Error(
        "UAKS_MASTER_KEY is required with Firebase sync. Run `node bin/uaks.js init` once and copy the same value to every machine."
      );
    }
    config.masterKey = readOrCreate("master.key");
  }
  if (!config.adminToken) config.adminToken = readOrCreate("admin-token");
  return created;
}

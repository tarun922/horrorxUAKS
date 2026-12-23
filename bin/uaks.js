#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadEnvFile, loadConfig, bootstrap } from "../src/config.js";
import { createStore } from "../src/store/index.js";
import { App, VERSION } from "../src/app.js";
import { createServer } from "../src/server.js";
import { Tunnel, findCloudflared, installCloudflared } from "../src/tunnel.js";
import { PRESETS, GROUPS, CHECKED_ON } from "../src/providers/presets.js";
import { newSecret } from "../src/crypto.js";
import { importLocalVault } from "../src/migrate.js";

const argv = process.argv.slice(2);
const flags = {};
const pos = [];
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a.startsWith("--")) {
    const k = a.slice(2);
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith("--") && !["tunnel", "firebase", "help"].includes(k)) {
      flags[k] = next;
      i++;
    } else flags[k] = true;
  } else pos.push(a);
}
const [cmd = "help", sub, ...rest] = pos;

loadEnvFile(path.join(process.cwd(), ".env"));
if (flags.port) process.env.UAKS_PORT = String(flags.port);
if (flags.host) process.env.UAKS_HOST = String(flags.host);
if (flags.store) process.env.UAKS_STORE = String(flags.store);
let config = loadConfig();
loadEnvFile(path.join(config.dataDir, ".env"));
config = loadConfig();
if (flags.tunnel) config.tunnel.enabled = true;

const c = process.stdout.isTTY ? { dim: (s) => `\x1b[2m${s}\x1b[0m`, b: (s) => `\x1b[1m${s}\x1b[0m`, ok: (s) => `\x1b[32m${s}\x1b[0m`, bad: (s) => `\x1b[31m${s}\x1b[0m`, amber: (s) => `\x1b[33m${s}\x1b[0m` } : { dim: (s) => s, b: (s) => s, ok: (s) => s, bad: (s) => s, amber: (s) => s };

import { TOOLS } from "../src/setup/snippets.js";
import { serveMcp } from "../src/tools/mcp-server.js";

if (cmd === "service") {
  const { unit } = await import("../src/setup/service.js");
  const text = unit(path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."));
  if (!flags.write) console.log(text + "\n# Run with --write to save it, then:\n#   systemctl --user daemon-reload && systemctl --user enable --now uaks");
  else {
    const file = path.join(process.env.HOME, ".config/systemd/user/uaks.service");
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, text);
    console.log(`Written to ${file}\nNow run:\n  systemctl --user daemon-reload && systemctl --user enable --now uaks`);
  }
  process.exit(0);
}
if (cmd === "mcp") {
  await serveMcp(config.dataDir);
  await new Promise(() => {}); // runs until the client closes stdin
}
if (cmd === "setup") {
  const t = TOOLS[sub];
  if (!t) {
    console.log(`uaks setup <tool> [--key YOUR_KEY] [--url http://127.0.0.1:${config.port}] [--write]\n\ntools: ${Object.keys(TOOLS).join(", ")}`);
    process.exit(sub ? 1 : 0);
  }
  const text = t.text({ base: String(flags.url || `http://127.0.0.1:${config.port || 8787}`).replace(/\/$/, ""), key: String(flags.key || "YOUR_UAKS_KEY") });
  console.log(`# ${t.title}${t.file ? `  (${t.file})` : ""}\n${text}`);
  if (flags.write && t.write) {
    const file = t.file.replace("~", process.env.HOME);
    const old = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
    if (old.includes("[model_providers.uaks]")) console.log("\nAlready set up, nothing changed.");
    else {
      if (old) fs.copyFileSync(file, file + ".bak");
      fs.mkdirSync(path.dirname(file), { recursive: true });
      // a new top-level model line must come first in TOML, so UAKS's block goes before the old content
      const at = old.search(/^\s*\[/m);
      const top = at < 0 ? old : old.slice(0, at); // only top-level keys, not a model inside a [profile]
      fs.writeFileSync(file, text.split("\n# then")[0] + "\n\n" + top.replace(/^model(_provider)?\s*=.*$/gm, "# $&") + (at < 0 ? "" : old.slice(at)));
      console.log(`\nWritten to ${file} (backup: ${file}.bak).`);
    }
  }
  process.exit(0);
}

const HELP = `horrorxUAKS ${VERSION}  HorrorX Unified API Key System

  uaks init [--firebase]            create .env with a master key and an admin token
  uaks start [--tunnel] [--port N]  run the gateway and web UI (--tunnel: public Cloudflare URL)
  uaks doctor                       check Node, storage, Firebase and cloudflared
  uaks verify                       prove where your keys are stored (reads them back from Firebase)
  uaks migrate [--overwrite]        copy the keys in the local vault into Firebase
  uaks presets                      list every built-in provider with where to get a key
  uaks provider add <preset> [--name N] [--url U] [--keys "k1,k2"]
  uaks provider list
  uaks key add <provider> <key...>
  uaks client new [label] [--rpm N] create a client key for an agent (shown once)
  uaks setup <tool>                 config for Codex, Claude Code, Gemini, VS Code, Zed, ZCode, Cursor, Continue, OpenCode...
  uaks service [--write]            start UAKS at login (systemd user service)
  uaks mcp                          run UAKS tools and skills as an MCP server (stdio)
  uaks status                       providers, keys and clients at a glance
  uaks tunnel install               download cloudflared into the data directory

presets: ${PRESETS.map((p) => p.id).join(", ")}
`;

async function openApp() {
  const created = bootstrap(config);
  const app = new App({ config, store: createStore(config) });
  await app.init();
  return { app, created };
}

async function main() {
  switch (cmd) {
    case "help":
    case "--help":
    case undefined:
      return console.log(HELP);
    case "init":
      return init();
    case "start":
      return start();
    case "doctor":
      return doctor();
    case "verify":
      return verifyCmd();
    case "migrate":
      return migrateCmd();
    case "presets":
      return presets();
    case "provider":
      return providerCmd();
    case "key":
      return keyCmd();
    case "client":
      return clientCmd();
    case "status":
      return status();
    case "tunnel":
      if (sub === "install") {
        const r = await installCloudflared(config);
        return console.log(`${c.ok("installed")} ${r.path}\n${r.version}`);
      }
      return console.log(HELP);
    default:
      console.log(`Unknown command "${cmd}".\n`);
      console.log(HELP);
      process.exitCode = 1;
  }
}

function init() {
  const file = path.join(process.cwd(), ".env");
  const have = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
  const has = (k) => new RegExp(`^${k}=.+`, "m").test(have);
  const add = [];
  const out = {};
  if (!has("UAKS_MASTER_KEY")) add.push(`UAKS_MASTER_KEY=${(out.master = newSecret())}`);
  if (!has("UAKS_ADMIN_TOKEN")) add.push(`UAKS_ADMIN_TOKEN=${(out.admin = newSecret())}`);
  if (flags.firebase && !has("UAKS_STORE")) add.push("UAKS_STORE=firestore", "UAKS_FIREBASE_CREDENTIALS=./firebase-service-account.json", "UAKS_NAMESPACE=default");
  if (!add.length) return console.log(".env already has everything. Nothing changed.");
  fs.writeFileSync(file, (have && !have.endsWith("\n") ? have + "\n" : have) + add.join("\n") + "\n", { mode: 0o600 });
  console.log(`${c.ok("wrote")} ${file}`);
  if (out.master) console.log(`\n${c.amber("Back up UAKS_MASTER_KEY.")} It encrypts every provider key. Without it, keys stored in Firebase cannot be read.\nUse the same value on every machine that shares your Firebase project.`);
  if (out.admin) console.log(`\nWeb UI password (UAKS_ADMIN_TOKEN): ${out.admin}`);
  if (flags.firebase) console.log(`\nNext: put your Firebase service-account JSON at ./firebase-service-account.json and run  npm install firebase-admin`);
  console.log(`\nStart it with:  node bin/uaks.js start --tunnel`);
}

async function start() {
  const { app, created } = await openApp();
  await reportLocalVault(app);
  const server = createServer(app);
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(config.port, config.host, resolve);
  }).catch((e) => {
    console.error(e.code === "EADDRINUSE" ? `Port ${config.port} is already in use. Try --port ${config.port + 1}.` : e.message);
    process.exit(1);
  });
  const local = `http://127.0.0.1:${config.port}`;
  let firstKey = null;
  if (app.clients.size === 0) firstKey = (await app.createClient({ label: "first agent" })).key;

  let tunnel = null;
  if (config.tunnel.enabled) {
    const bin = findCloudflared(config);
    if (!bin) {
      app.setTunnel({ state: "error", error: "cloudflared is not installed" });
      console.log(c.bad("cloudflared not found.") + "  Run  node bin/uaks.js tunnel install  (or install it from Cloudflare), then start again with --tunnel.");
    } else {
      tunnel = new Tunnel({
        bin,
        port: config.port,
        token: config.tunnel.token,
        publicUrl: config.tunnel.publicUrl,
        onUpdate: (u) => {
          const was = app.tunnel.url;
          app.setTunnel(u);
          if (u.url && u.url !== was) printEndpoint(u.url);
          if (u.error && u.state !== "connected") console.log(c.dim(`tunnel: ${u.state} ${u.error}`));
        },
      });
      tunnel.start();
    }
  }
  const printEndpoint = (url) => console.log(`\n${c.b("Public endpoint")}  ${c.amber(url + "/v1")}\n${c.dim("Use it as the OpenAI base URL in any agent, with a client key from the web UI.")}`);

  console.log(c.b("horrorxUAKS " + VERSION));
  console.log(app.store.status.kind === "firestore"
    ? `Keys stored    ${c.ok("Firebase project " + (app.store.status.projectId || "") + ", namespace " + config.namespace + ", encrypted")}`
    : `Keys stored    ${c.amber("this computer only, NOT in Firebase")}  ${c.dim("(see docs/GUIDE.md, section 7)")}`);
  console.log(`Web UI          ${c.amber(local + "/ui/")}`);
  console.log(`Local endpoint  ${local}/v1`);
  if (created["admin-token"]) console.log(`\nWeb UI password ${c.amber(config.adminToken)}  ${c.dim("(saved in " + created["admin-token"] + ")")}`);
  if (created["master.key"]) console.log(c.dim(`Master key created at ${created["master.key"]}. Back it up if you rely on this machine's keys.`));
  if (firstKey) console.log(`\nFirst client key (shown once): ${c.amber(firstKey)}\n${c.dim("Create more in the UI under Clients.")}`);

  const stop = async () => {
    tunnel?.stop();
    server.close();
    await app.close();
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}

async function doctor() {
  let bad = 0;
  const line = (ok, msg, hint = "") => {
    if (!ok) bad++;
    console.log(`${ok ? c.ok("ok ") : c.bad("fix")}  ${msg}${!ok && hint ? c.dim("  " + hint) : ""}`);
  };
  const [maj, min] = process.versions.node.split(".").map(Number);
  line(maj > 18 || (maj === 18 && min >= 17), `Node ${process.versions.node}`, "needs 18.17 or newer");
  line(!!(config.masterKey || fs.existsSync(path.join(config.dataDir, "master.key"))), "master key", "run `uaks init`");
  line(!!(config.adminToken || fs.existsSync(path.join(config.dataDir, "admin-token"))) || true, "admin token (created on first start if missing)");
  console.log(c.dim(`    store: ${config.store}   data dir: ${config.dataDir}`));
  if (config.store === "firestore") {
    try {
      await import("firebase-admin/app");
      line(true, "firebase-admin installed");
    } catch {
      line(false, "firebase-admin installed", "run: npm install firebase-admin");
    }
    line(!!(config.firebase.credentials || config.firebase.credentialsB64 || process.env.FIRESTORE_EMULATOR_HOST), "Firebase credentials set", "UAKS_FIREBASE_CREDENTIALS=./firebase-service-account.json");
    if (config.firebase.credentials) line(fs.existsSync(config.firebase.credentials), `credentials file exists (${config.firebase.credentials})`);
    try {
      const t0 = Date.now();
      const { app } = await openApp();
      line(true, `connected to Firestore project ${app.store.status.projectId} in ${Date.now() - t0} ms, namespace "${config.namespace}"`);
      const r = await app.verifyStorage();
      line(r.probe?.ok, "test document written to Firebase and read back", r.probe?.error || "");
      line(r.ok, `${r.counts.keys} provider keys in Firebase, all encrypted and readable with your master key`, r.problems?.[0] || "");
      const lv = await app.refreshLocalVault();
      if (lv?.found) line(!lv.error && !lv.missing?.total, lv.error ? "a local vault exists but cannot be unlocked" : lv.missing?.total ? `${lv.missing.keys} keys on this computer are not in Firebase yet` : "nothing on this computer is missing from Firebase", lv.error ? lv.error : "run: node bin/uaks.js migrate");
      await app.close();
    } catch (e) {
      line(false, "Firestore connection", e.message);
    }
  } else {
    try {
      const { app } = await openApp();
      line(true, `local store opened (${app.providers.size} providers, ${[...app.keysById.keys()].length} keys)`);
      await app.close();
    } catch (e) {
      line(false, "local store", e.message);
    }
  }
  const cf = findCloudflared(config);
  line(!!cf, cf ? `cloudflared found (${cf})` : "cloudflared (only needed for --tunnel)", cf ? "" : "run: node bin/uaks.js tunnel install");
  process.exitCode = bad ? 1 : 0;
}

function printVerify(r) {
  if (!r.inFirebase) {
    console.log(`${c.bad("NOT in Firebase")}  ${r.message}`);
    console.log(`${r.counts.keys} ${r.counts.keys === 1 ? "key" : "keys"} on this computer. ${r.howTo}`);
    return;
  }
  console.log(`Storage      Firebase project ${r.projectId || "(default)"}, namespace ${r.namespace}`);
  console.log(`Write test   ${r.probe.ok ? c.ok("ok") : c.bad("failed")}  ${r.probe.ms} ms${r.probe.error ? "  " + r.probe.error : ""}`);
  console.log(`In Firebase  ${r.counts.providers} providers, ${r.counts.keys} provider keys, ${r.counts.clients} client keys, ${r.counts.aliases} routes`);
  for (const k of r.keys) {
    console.log(`  ${k.providerId.padEnd(16)} ${k.label.padEnd(18)} ****${k.last4}  ${k.path}  ${k.encrypted ? c.ok("encrypted") : c.bad("NOT encrypted")}  ${k.decrypts ? c.ok("decrypts") : c.bad("cannot decrypt")}${k.plaintextInCloud ? "  " + c.bad("PLAINTEXT FOUND") : ""}`);
  }
  console.log(r.ok ? `\n${c.ok("OK")}  ${r.message}\nSee them yourself: ${r.console}` : `\n${c.bad("PROBLEMS")}\n  ${r.problems.join("\n  ")}`);
}

async function verifyCmd() {
  const { app } = await openApp();
  const r = await app.verifyStorage();
  printVerify(r);
  await app.close();
  process.exitCode = r.ok ? 0 : 1;
}

async function migrateCmd() {
  if (config.store !== "firestore") {
    console.log(`${c.bad("Firebase is not configured.")} Run  node bin/uaks.js init --firebase , put your service-account JSON in place, then run migrate again.`);
    process.exitCode = 1;
    return;
  }
  bootstrap(config);
  const to = new App({ config, store: createStore(config) });
  await to.init();
  console.log(`Copying the local vault in ${config.dataDir} to Firebase project ${to.store.status.projectId}, namespace ${config.namespace} ...`);
  const r = await importLocalVault({ config, to, overwrite: !!flags.overwrite });
  if (!r.found) {
    console.log(`There is no local vault with keys in ${config.dataDir}. Nothing to copy.`);
    await to.close();
    return;
  }
  if (r.error) {
    console.log(`${c.bad("Could not open the local vault:")} ${r.error}`);
    await to.close();
    process.exitCode = 1;
    return;
  }
  const m = r.result;
  console.log(`copied: ${m.providers} providers, ${m.keys} keys, ${m.clients} client keys, ${m.aliases} routes${m.settings ? ", settings" : ""}  ${c.dim(`(unlocked with ${r.source})`)}`);
  if (m.skipped) console.log(c.dim(`skipped ${m.skipped} that already exist in Firebase (use --overwrite to replace them)`));
  for (const f of m.failed) console.log(`${c.bad("failed")} ${f.id}: ${f.reason}`);
  console.log("\nChecking what is now in Firebase ...\n");
  const v = await to.verifyStorage();
  printVerify(v);
  await to.close();
  process.exitCode = v.ok && !m.failed.length ? 0 : 1;
}

/** Switching to Firebase starts from an empty cloud vault. Bring the keys already on this machine along instead of leaving them behind. */
async function reportLocalVault(app) {
  if (app.store.status.kind !== "firestore") return;
  try {
    const r = await app.syncLocalVault({ auto: process.env.UAKS_NO_AUTO_IMPORT !== "1" });
    if (r.ran && r.result) {
      const m = r.result;
      console.log(`${c.ok("Imported your existing keys from this computer into Firebase:")} ${m.keys} keys, ${m.providers} providers, ${m.clients} client keys, ${m.aliases} routes.`);
      console.log(c.dim(`The local copy stays in ${config.dataDir} as a backup. Delete it once you are sure everything is in Firebase (node bin/uaks.js verify).\n`));
    } else if (r.localVault?.found && r.localVault.error) {
      console.log(`${c.amber("Found keys on this computer that are not in Firebase, but the local vault could not be unlocked.")}\n  ${r.localVault.error}\n`);
    } else if (r.localVault?.found && r.localVault.missing?.total) {
      const mi = r.localVault.missing;
      console.log(`${c.amber(`Found ${mi.keys} keys and ${mi.providers} providers on this computer that are not in Firebase.`)} Import them with  node bin/uaks.js migrate  or from Settings in the web UI.\n`);
    }
  } catch (e) {
    console.log(`${c.bad("Could not check the local vault:")} ${e.message}\n`);
  }
}

function presets() {
  for (const g of GROUPS) {
    const list = PRESETS.filter((p) => p.group === g);
    if (!list.length) continue;
    console.log(`\n${c.b(g)}`);
    for (const p of list) {
      console.log(`  ${p.id.padEnd(17)} ${p.name}${p.free ? c.ok("  free tier") : ""}`);
      if (p.keyUrl) console.log(c.dim(`  ${" ".repeat(17)} key: ${p.keyUrl}`));
    }
  }
  console.log(c.dim(`\nBase URLs marked verified were checked against provider docs on ${CHECKED_ON}. Add one with: node bin/uaks.js provider add <id> --keys "key1,key2"`));
}

async function providerCmd() {
  const { app } = await openApp();
  if (sub === "list") {
    for (const p of app.providers.values()) console.log(`${p.id.padEnd(14)} ${p.baseUrl}  ${(app.keysByProvider.get(p.id) || []).length} keys`);
  } else if (sub === "add") {
    const [preset] = rest;
    if (!preset) return console.log("Usage: uaks provider add <preset> [--name N] [--url U] [--keys \"k1,k2\"]\npresets: " + PRESETS.map((p) => p.id).join(", "));
    const p = await app.addProvider({ preset, name: flags.name, baseUrl: flags.url });
    const k = flags.keys ? await app.addKeys(p.id, String(flags.keys).split(/[\s,]+/)) : null;
    console.log(`${c.ok("added")} ${p.id} (${p.baseUrl})${k ? `  ${k.added} keys` : ""}`);
  } else console.log(HELP);
  await app.close();
}
async function keyCmd() {
  if (sub !== "add" || rest.length < 2) return console.log("Usage: uaks key add <provider> <key...>");
  const { app } = await openApp();
  const r = await app.addKeys(rest[0], rest.slice(1));
  console.log(`${c.ok("added")} ${r.added}  duplicates ${r.duplicates}  invalid ${r.invalid}`);
  await app.close();
}
async function clientCmd() {
  if (sub !== "new") return console.log("Usage: uaks client new [label] [--rpm N]");
  const { app } = await openApp();
  const r = await app.createClient({ label: rest.join(" ") || "agent", rpm: flags.rpm });
  console.log(`client key for "${r.client.label}" (shown once):\n${c.amber(r.key)}`);
  await app.close();
}
async function status() {
  const { app } = await openApp();
  const s = app.publicState();
  console.log(`store ${s.store.kind}  providers ${s.providers.length}  routes ${s.aliases.length}  clients ${s.clients.length}`);
  for (const p of s.providers) console.log(`  ${p.id.padEnd(14)} ${p.keys.filter((k) => k.state === "active").length}/${p.keys.length} keys active  ${p.baseUrl}`);
  await app.close();
}

main().catch((e) => {
  console.error(c.bad("error:"), e.message);
  process.exit(1);
});

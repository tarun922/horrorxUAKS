// Starts a demo gateway with fake providers so the UI can be exercised. Not part of the product.
import { startGateway, mockUpstream, json, chatOk, tmpDir } from "./helpers.js";
import { App } from "../src/app.js";
import { FileStore } from "../src/store/file.js";
import { loadConfig } from "../src/config.js";
import { FakeCloud } from "./fake-firestore.js";
import { FirestoreStore } from "../src/store/firestore.js";
const good = await mockUpstream((req, res) => { if (req.url.endsWith("/models")) return json(res, 200, { data: [{ id: "llama-3.3-70b" }, { id: "qwen3-coder" }] }); json(res, 200, chatOk("ready")); });
const limited = await mockUpstream((req, res) => { if (req.url.endsWith("/models")) return json(res, 200, { data: [{ id: "free-model:free" }] }); const k = req.headers.authorization || ""; k.endsWith("ONE") ? json(res, 429, { error: { message: "limit" } }, { "retry-after": "90" }) : json(res, 200, chatOk("from key two")); });
// SEED_LOCAL=1: keys that were saved on this computer before Firebase was switched on, so the import flow can be tried
let localDir = null;
if (process.env.SEED_LOCAL === "1") {
  localDir = tmpDir();
  const local = await new App({ config: { ...loadConfig({}), dataDir: localDir, masterKey: "earlier-local-master", adminToken: "x" }, store: new FileStore({ dir: localDir, watch: false }), logger: { error() {}, log() {} } }).init();
  await local.addProvider({ id: "groq-old", name: "Groq (from before)", baseUrl: good.url + "/openai/v1" });
  await local.addKeys("groq-old", ["gsk_before_firebase_AAAA1111", "gsk_before_firebase_BBBB2222"], "old account");
  await local.createClient({ label: "old laptop agent" });
  await local.close();
  (await import("node:fs")).writeFileSync(localDir + "/master.key", "earlier-local-master\n");
}
const gw = await startGateway(
  process.env.SEED_STORE === "firestore"
    ? { port: 0, store: new FirestoreStore({ firestore: new FakeCloud().firestore() }), ...(localDir ? { dataDir: localDir, masterKey: "firebase-master" } : {}) }
    : { port: 0 }
);
if (localDir) await gw.app.refreshLocalVault();
await gw.app.addProvider({ id: "groq", name: "Groq", preset: "groq", baseUrl: good.url + "/openai/v1" });
await gw.app.addKeys("groq", ["gsk_demo_key_AAAA1111", "gsk_demo_key_BBBB2222"], "main account");
await gw.app.addProvider({ id: "openrouter", name: "OpenRouter", preset: "openrouter", baseUrl: limited.url });
await gw.app.addKeys("openrouter", ["sk-or-demo-ONE", "sk-or-demo-TWO", "sk-or-demo-THREE"]);
await gw.app.disableKey([...gw.app.keysById.values()].find((k) => k.last4 === "HREE").id, "Rejected by the provider (HTTP 401). The key looks invalid or revoked.");
await gw.app.refreshModels("groq"); await gw.app.refreshModels("openrouter");
await gw.app.putAlias("auto", { targets: [{ provider: "openrouter", model: "free-model:free" }, { provider: "groq", model: "llama-3.3-70b" }] });
const strict = await mockUpstream((req, res) => json(res, 400, { error: { message: "input rejected by content safety screening" } }));
await gw.app.addProvider({ id: "strict", name: "Strict Lab", baseUrl: strict.url });
await gw.app.addKeys("strict", ["sk-strict-lab-key-1111"]);
await gw.app.putAlias("super", { targets: [{ provider: "strict", model: "m" }, { provider: "groq", model: "llama-3.3-70b" }] });
await gw.app.putAlias("only-strict", { targets: [{ provider: "strict", model: "m" }] });
for (let i = 0; i < 6; i++) await gw.chat("auto");
await gw.chat("nope/model");
await gw.chat("super");
await gw.chat("only-strict");
console.log(JSON.stringify({ base: gw.base, key: gw.key, up: good.url }));
setInterval(() => gw.chat("groq/llama-3.3-70b").catch(() => {}), 1500);

import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { App } from "../src/app.js";
import { FileStore } from "../src/store/file.js";
import { FirestoreStore } from "../src/store/firestore.js";
import { openLocalVault } from "../src/migrate.js";
import { loadConfig } from "../src/config.js";
import { startGateway, tmpDir } from "../testkit/helpers.js";
import { FakeCloud } from "../testkit/fake-firestore.js";

const quiet = { error() {}, log() {} };
const cfg = (over = {}) => ({ ...loadConfig({}), adminToken: "a", ...over });
const S1 = "sk-local-secret-key-1111";
const S2 = "sk-local-secret-key-2222";

/** a vault that was used before Firebase: file store in dir, like a first run without any configuration */
async function makeLocal(dir, master, { masterFile = true } = {}) {
  const app = await new App({ config: cfg({ dataDir: dir, masterKey: master }), store: new FileStore({ dir, watch: false }), logger: quiet }).init();
  await app.addProvider({ id: "groq", name: "Groq", baseUrl: "https://api.groq.test/v1" });
  await app.addKeys("groq", [S1, S2], "main");
  await app.putAlias("auto", { targets: [{ provider: "groq", model: "m" }] });
  const { key } = await app.createClient({ label: "agent" });
  await app.close();
  if (masterFile) fs.writeFileSync(path.join(dir, "master.key"), master + "\n");
  return key;
}
const cloudApp = (cloud, dir, master = "cloud-master") => new App({ config: cfg({ dataDir: dir, masterKey: master }), store: new FirestoreStore({ firestore: cloud.firestore() }), logger: quiet }).init();
const settle = () => new Promise((r) => setTimeout(r, 25));

test("switching to Firebase brings the keys you already had, instead of starting empty", async () => {
  const dir = tmpDir();
  const clientKey = await makeLocal(dir, "auto-generated-local-master");
  const before = fs.readFileSync(path.join(dir, "vault.json"), "utf8");

  const cloud = new FakeCloud();
  const app = await cloudApp(cloud, dir, "brand-new-firebase-master"); // a different master key than the one that made the local vault
  assert.equal(app.providers.size, 0, "Firebase starts empty: this is what looked like 'everything disappeared'");

  const r = await app.syncLocalVault({ auto: true });
  assert.equal(r.ran, true);
  assert.deepEqual([r.result.providers, r.result.keys, r.result.clients, r.result.aliases], [1, 2, 1, 1]);
  assert.match(r.source, /master\.key/);
  await settle();

  assert.deepEqual([...app.keysById.values()].map((k) => app.secretFor(k)).sort(), [S1, S2].sort(), "the real keys arrive intact and are readable with the new master key");
  assert.ok(app.aliases.has("auto"));
  assert.ok(app.authenticate({ headers: { authorization: `Bearer ${clientKey}` }, socket: {} }), "the client key keeps working");
  assert.ok(!cloud.dump().includes("local-secret-key"), "nothing reaches Firebase in plain text");
  assert.equal(fs.readFileSync(path.join(dir, "vault.json"), "utf8"), before, "the local vault is left exactly as it was");
  const v = await app.verifyStorage();
  assert.equal(v.ok, true, JSON.stringify(v.problems));

  const again = await app.syncLocalVault({ auto: true });
  assert.equal(again.ran, false);
  assert.equal(again.localVault.missing.total, 0, "nothing left to import");
  await app.close();
});

test("when Firebase already has data nothing is merged on its own, but you are told and can import the rest", async () => {
  const dir = tmpDir();
  await makeLocal(dir, "local-master");
  const cloud = new FakeCloud();
  const app = await cloudApp(cloud, dir);
  await app.addProvider({ id: "gemini", name: "Gemini", baseUrl: "https://gemini.test/v1" });
  await app.addKeys("gemini", ["sk-already-in-firebase-9999"]);

  const r = await app.syncLocalVault({ auto: true });
  assert.equal(r.ran, false);
  assert.equal(app.providers.has("groq"), false, "no surprise merge");
  assert.deepEqual([r.localVault.missing.providers, r.localVault.missing.keys, r.localVault.missing.aliases], [1, 2, 1]);

  const manual = await app.syncLocalVault({ auto: false });
  assert.equal(manual.ran, true);
  assert.equal(manual.result.keys, 2);
  assert.ok(app.providers.has("groq") && app.providers.has("gemini"), "both are there; the existing one was kept");
  assert.equal(app.keysById.size, 3);
  assert.equal((await app.syncLocalVault({ auto: false })).result.keys, 0, "importing twice adds nothing");
  await app.close();
});

test("the local vault is unlocked with whichever master key can open it", async () => {
  const dir = tmpDir();
  await makeLocal(dir, "shared-master", { masterFile: false });
  const same = await openLocalVault(cfg({ dataDir: dir, masterKey: "shared-master" }));
  assert.equal(same.source, "UAKS_MASTER_KEY");
  await same.app.close();

  const locked = await openLocalVault(cfg({ dataDir: dir, masterKey: "some-other-master" }));
  assert.equal(locked.found, true);
  assert.match(locked.error, /UAKS_LOCAL_MASTER_KEY/);
  assert.equal(locked.counts.keys, 2);

  process.env.UAKS_LOCAL_MASTER_KEY = "shared-master";
  try {
    const viaEnv = await openLocalVault(cfg({ dataDir: dir, masterKey: "some-other-master" }));
    assert.equal(viaEnv.source, "UAKS_LOCAL_MASTER_KEY");
    await viaEnv.app.close();
  } finally {
    delete process.env.UAKS_LOCAL_MASTER_KEY;
  }
});

test("no local vault, an empty one, or the plain local mode: nothing happens", async () => {
  const empty = tmpDir();
  assert.deepEqual(await openLocalVault(cfg({ dataDir: empty, masterKey: "m" })), { found: false });
  const onlyMeta = tmpDir();
  const a = await new App({ config: cfg({ dataDir: onlyMeta, masterKey: "m" }), store: new FileStore({ dir: onlyMeta, watch: false }), logger: quiet }).init();
  await a.close();
  assert.deepEqual(await openLocalVault(cfg({ dataDir: onlyMeta, masterKey: "m" })), { found: false }, "a vault with no content is not worth importing");

  const dir = tmpDir();
  const local = await new App({ config: cfg({ dataDir: dir, masterKey: "m" }), store: new FileStore({ dir, watch: false }), logger: quiet }).init();
  assert.deepEqual(await local.syncLocalVault({ auto: true }), { applicable: false });
  assert.equal(await local.refreshLocalVault(), null);
  await local.close();

  const cloud = new FakeCloud();
  const app = await cloudApp(cloud, empty);
  const r = await app.syncLocalVault({ auto: true });
  assert.equal(r.found, false);
  assert.equal(r.ran, false);
  await app.close();
});

test("admin API: see what is missing in Firebase and import it with one request", async () => {
  const dir = tmpDir();
  await makeLocal(dir, "local-master");
  const cloud = new FakeCloud();
  const gw = await startGateway({ store: new FirestoreStore({ firestore: cloud.firestore() }), dataDir: dir, masterKey: "cloud-master" });
  try {
    let state = await (await gw.admin("GET", "/state")).json();
    assert.equal(state.localVault, null, "not looked at yet");
    const look = await (await gw.admin("GET", "/sync/local")).json();
    assert.equal(look.applicable, true);
    assert.equal(look.missing.keys, 2);
    state = await (await gw.admin("GET", "/state")).json();
    assert.equal(state.localVault.missing.keys, 2);
    assert.ok(!JSON.stringify(state).includes("local-secret-key"));

    const r = await gw.admin("POST", "/sync/import-local");
    const out = await r.json();
    assert.equal(r.status, 200);
    assert.match(out.message, /^Imported 2 keys, 1 provider, 1 client key and 1 route into Firebase\.$/);
    state = await (await gw.admin("GET", "/state")).json();
    assert.equal(state.localVault.missing.total, 0);
    assert.equal(state.providers.find((p) => p.id === "groq").keys.length, 2);
    assert.ok(!JSON.stringify(out).includes("local-secret-key"), "the answer never contains a key");
  } finally {
    await gw.close();
  }
});

test("admin API: importing makes no sense without Firebase and says so", async () => {
  const gw = await startGateway();
  try {
    const r = await gw.admin("POST", "/sync/import-local");
    assert.equal(r.status, 400);
    assert.match((await r.json()).error.message, /only on this computer/);
    assert.deepEqual(await (await gw.admin("GET", "/sync/local")).json(), { applicable: false });
  } finally {
    await gw.close();
  }
});

import test from "node:test";
import assert from "node:assert/strict";
import { App } from "../src/app.js";
import { FileStore } from "../src/store/file.js";
import { FirestoreStore } from "../src/store/firestore.js";
import { migrate } from "../src/migrate.js";
import { bootstrap, loadConfig } from "../src/config.js";
import { startGateway, tmpDir } from "../testkit/helpers.js";
import { FakeCloud } from "../testkit/fake-firestore.js";

const quiet = { error() {}, log() {} };
const cfg = (over = {}) => ({ ...loadConfig({}), dataDir: tmpDir(), masterKey: "master-one", adminToken: "a", ...over });
const cloudApp = (cloud, over = {}) => new App({ config: cfg(over), store: new FirestoreStore({ firestore: cloud.firestore() }), logger: quiet }).init();
const SECRET = "sk-REAL-SECRET-key-123456";

test("a write Firebase never stored is reported as an error, not as saved", async () => {
  const cloud = new FakeCloud();
  const app = await cloudApp(cloud);
  await app.addProvider({ id: "p1", name: "P1", baseUrl: "https://example.test/v1" });
  cloud.dropWrites = true;
  await assert.rejects(app.addKeys("p1", [SECRET]), /did not confirm/);
  assert.equal(app.keysById.size, 0, "nothing may appear locally either");
  cloud.dropWrites = false;
  const ok = await app.addKeys("p1", [SECRET]);
  assert.equal(ok.added, 1);
  await app.close();
});

test("verifyStorage reads keys back from Firebase: encrypted, decryptable, no plaintext", async () => {
  const cloud = new FakeCloud();
  const app = await cloudApp(cloud);
  await app.addProvider({ id: "groq", name: "Groq", baseUrl: "https://api.groq.test/v1" });
  await app.addKeys("groq", [SECRET, "sk-second-secret-key-777777"]);
  const r = await app.verifyStorage();
  assert.equal(r.ok, true, JSON.stringify(r.problems));
  assert.equal(r.inFirebase, true);
  assert.equal(r.counts.keys, 2);
  assert.ok(r.probe.ok);
  assert.ok(r.keys.every((k) => k.encrypted && k.decrypts && !k.plaintextInCloud));
  assert.match(r.keys[0].path, /^uaks_default_keys\/k_/);
  assert.match(r.message, /2 provider keys are stored in Firebase/);
  assert.ok(!cloud.dump().includes("REAL-SECRET") && !cloud.dump().includes("second-secret"), "the cloud copy holds no plain key");
  assert.ok(cloud.dump().includes('"v1:'), "it holds ciphertext");
  await app.close();
});

test("verifyStorage flags a plain-text key or one that cannot be decrypted", async () => {
  const cloud = new FakeCloud();
  const app = await cloudApp(cloud);
  await app.addProvider({ id: "p1", name: "P1", baseUrl: "https://example.test/v1" });
  await app.addKeys("p1", [SECRET]);
  cloud._set("uaks_default_keys", "k_plain", { id: "k_plain", providerId: "p1", label: "oops", last4: "oops", sealed: "sk-not-encrypted-at-all", enabled: true, createdAt: 1 });
  cloud._set("uaks_default_keys", "k_junk", { id: "k_junk", providerId: "p1", label: "junk", last4: "junk", sealed: "v1:AAAA:BBBB:CCCC", enabled: true, createdAt: 2 });
  await new Promise((r) => setTimeout(r, 20));
  const r = await app.verifyStorage();
  assert.equal(r.ok, false);
  assert.ok(r.problems.some((p) => /not stored as ciphertext/.test(p)));
  assert.ok(r.problems.some((p) => /cannot be decrypted/.test(p)));
  await app.close();
});

test("verifyStorage tells you plainly when keys are only on this computer", async () => {
  const dir = tmpDir();
  const app = await new App({ config: cfg({ dataDir: dir }), store: new FileStore({ dir }), logger: quiet }).init();
  await app.addProvider({ id: "p1", name: "P1", baseUrl: "https://example.test/v1" });
  await app.addKeys("p1", [SECRET]);
  const r = await app.verifyStorage();
  assert.equal(r.inFirebase, false);
  assert.equal(r.ok, false);
  assert.match(r.message, /NOT in Firebase/);
  assert.equal(r.counts.keys, 1);
  await app.close();
});

test("migrate copies a local vault into Firebase and re-seals keys for the new master key", async () => {
  const dir = tmpDir();
  const local = await new App({ config: cfg({ dataDir: dir, masterKey: "local-master" }), store: new FileStore({ dir }), logger: quiet }).init();
  await local.addProvider({ id: "groq", name: "Groq", baseUrl: "https://api.groq.test/v1" });
  await local.addKeys("groq", [SECRET, "sk-second-secret-key-777777"]);
  await local.putAlias("auto", { targets: [{ provider: "groq", model: "m" }] });
  const { client, key: clientKey } = await local.createClient({ label: "agent" });
  await local.updateSettings({ maxKeyAttempts: 5 });

  const cloud = new FakeCloud();
  const dest = await cloudApp(cloud, { masterKey: "cloud-master" });
  const r = await migrate({ from: local, to: dest });
  assert.deepEqual([r.providers, r.keys, r.clients, r.aliases, r.settings, r.failed.length], [1, 2, 1, 1, 1, 0]);

  const copied = [...dest.keysById.values()].map((k) => dest.secretFor(k)).sort();
  assert.deepEqual(copied, [SECRET, "sk-second-secret-key-777777"].sort());
  assert.ok(!cloud.dump().includes("REAL-SECRET"));
  assert.ok(dest.authenticate({ headers: { authorization: `Bearer ${clientKey}` }, socket: {} }), "client keys still work");
  assert.equal(dest.settings.maxKeyAttempts, 5);
  const v = await dest.verifyStorage();
  assert.equal(v.ok, true, JSON.stringify(v.problems));

  const again = await migrate({ from: local, to: dest });
  assert.equal(again.keys + again.providers + again.clients, 0, "a second run copies nothing");
  assert.ok(again.skipped >= 4);
  await local.close();
  await dest.close();
});

test("admin API: POST /sync/verify returns the proof the UI shows", async () => {
  const cloud = new FakeCloud();
  const store = new FirestoreStore({ firestore: cloud.firestore() });
  const gw = await startGateway({ store });
  try {
    await gw.admin("POST", "/providers", { preset: "custom", name: "Lab", baseUrl: "https://example.test/v1", keys: "sk-lab-key-aaaaaaaa\nsk-lab-key-bbbbbbbb" });
    const r = await (await gw.admin("POST", "/sync/verify")).json();
    assert.equal(r.ok, true);
    assert.equal(r.counts.keys, 2);
    assert.ok(!JSON.stringify(r).includes("sk-lab-key"), "the verification result never contains a plain key");
    const state = await (await gw.admin("GET", "/state")).json();
    assert.equal(state.store.kind, "firestore");
  } finally {
    await gw.close();
  }
});

test("UAKS_REQUIRE_FIREBASE refuses to start when keys would only be stored locally", () => {
  assert.throws(() => bootstrap({ ...loadConfig({}), dataDir: tmpDir(), store: "file", requireFirebase: true }), /REQUIRE_FIREBASE/);
  assert.doesNotThrow(() => bootstrap({ ...loadConfig({}), dataDir: tmpDir(), store: "firestore", requireFirebase: true, masterKey: "m", adminToken: "a" }));
  assert.equal(loadConfig({ UAKS_REQUIRE_FIREBASE: "1" }).requireFirebase, true);
});

test("verifyStorage catches a plain copy of a key hiding in another field", async () => {
  const cloud = new FakeCloud();
  const app = await cloudApp(cloud);
  await app.addProvider({ id: "p1", name: "P1", baseUrl: "https://example.test/v1" });
  await app.addKeys("p1", [SECRET]);
  // the key itself is fine, but someone pasted it into a header value
  const prov = cloud.cols.get("uaks_default_providers").get("p1");
  cloud._set("uaks_default_providers", "p1", { ...prov, headers: { "X-Oops": SECRET } });
  await new Promise((r) => setTimeout(r, 20));
  const r = await app.verifyStorage();
  assert.equal(r.ok, false);
  assert.ok(r.keys[0].decrypts && r.keys[0].plaintextInCloud);
  assert.ok(r.problems.some((p) => /plain-text copy/.test(p)));
  await app.close();
});

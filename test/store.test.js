import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { App } from "../src/app.js";
import { FileStore } from "../src/store/file.js";
import { FirestoreStore } from "../src/store/firestore.js";
import { loadConfig } from "../src/config.js";
import { tmpDir } from "../testkit/helpers.js";
import { FakeCloud } from "../testkit/fake-firestore.js";

const quiet = { error() {}, log() {} };
const cfg = (over = {}) => ({ ...loadConfig({}), masterKey: "master-one", adminToken: "a", ...over });
const settle = (ms = 25) => new Promise((r) => setTimeout(r, ms));

test("file store: only ciphertext reaches the disk and data survives a restart", async () => {
  const dir = tmpDir();
  let app = await new App({ config: cfg({ dataDir: dir }), store: new FileStore({ dir }), logger: quiet }).init();
  await app.addProvider({ id: "p1", name: "P1", baseUrl: "http://127.0.0.1:1/v1" });
  await app.addKeys("p1", ["sk-live-PLAINTEXT-9999"]);
  const disk = fs.readFileSync(path.join(dir, "vault.json"), "utf8");
  assert.ok(!disk.includes("PLAINTEXT"), "the plain key must not be on disk");
  assert.ok(disk.includes("v1:"), "a sealed value is");
  await app.close();

  app = await new App({ config: cfg({ dataDir: dir }), store: new FileStore({ dir }), logger: quiet }).init();
  const key = [...app.keysById.values()][0];
  assert.equal(app.secretFor(key), "sk-live-PLAINTEXT-9999");
  await app.close();
});

test("file store: a wrong master key is refused instead of reading garbage", async () => {
  const dir = tmpDir();
  const a = await new App({ config: cfg({ dataDir: dir }), store: new FileStore({ dir }), logger: quiet }).init();
  await a.close();
  await assert.rejects(new App({ config: cfg({ dataDir: dir, masterKey: "different" }), store: new FileStore({ dir }), logger: quiet }).init(), /does not match/);
});

test("file store: edits made by another process (the CLI) show up in a running server", async () => {
  const dir = tmpDir();
  const server = await new App({ config: cfg({ dataDir: dir }), store: new FileStore({ dir }), logger: quiet }).init();
  const cli = await new App({ config: cfg({ dataDir: dir }), store: new FileStore({ dir }), logger: quiet }).init();
  await cli.addProvider({ id: "from-cli", name: "From CLI", baseUrl: "http://127.0.0.1:1/v1" });
  await new Promise((r) => setTimeout(r, 1800));
  assert.ok(server.providers.has("from-cli"));
  await server.close();
  await cli.close();
});

test("duplicate keys are ignored and bad ones counted", async () => {
  const dir = tmpDir();
  const app = await new App({ config: cfg({ dataDir: dir }), store: new FileStore({ dir }), logger: quiet }).init();
  await app.addProvider({ id: "p1", name: "P1", baseUrl: "http://127.0.0.1:1/v1" });
  const r1 = await app.addKeys("p1", ["sk-aaaaaaaa", "sk-aaaaaaaa", "short", "has space inside"]);
  assert.deepEqual([r1.added, r1.duplicates, r1.invalid], [1, 1, 2]);
  const r2 = await app.addKeys("p1", ["sk-aaaaaaaa", "sk-bbbbbbbb"]);
  assert.deepEqual([r2.added, r2.duplicates], [1, 1]);
  await app.close();
});

test("validation: ids, urls, headers and routes", async () => {
  const dir = tmpDir();
  const app = await new App({ config: cfg({ dataDir: dir }), store: new FileStore({ dir }), logger: quiet }).init();
  await assert.rejects(app.addProvider({ name: "x", baseUrl: "ftp://nope" }), /http/);
  await assert.rejects(app.addProvider({ name: "x", baseUrl: "not a url" }), /valid URL/);
  const p = await app.addProvider({ name: "Open Router", preset: "openrouter" });
  assert.equal(p.id, "open-router");
  const p2 = await app.addProvider({ name: "Open Router", preset: "openrouter" });
  assert.equal(p2.id, "open-router-2");
  const h = await app.addProvider({ id: "h", name: "H", baseUrl: "http://x.test/v1/", headers: { Authorization: "steal", "X-Ok": "1" } });
  assert.deepEqual(h.headers, { "X-Ok": "1" });
  assert.equal(h.baseUrl, "http://x.test/v1");
  await assert.rejects(app.putAlias("bad/name", { targets: [{ provider: "h", model: "m" }] }), /slash/i);
  await assert.rejects(app.putAlias("ok", { targets: [{ provider: "ghost", model: "m" }] }), /Unknown provider/);
  await app.deleteProvider("h");
  assert.ok(!app.providers.has("h"));
  await app.close();
});

test("firestore store: two machines share one live configuration, only ciphertext in the cloud", async () => {
  const cloud = new FakeCloud();
  const mk = () => new App({ config: cfg({ dataDir: tmpDir(), namespace: "t" }), store: new FirestoreStore({ namespace: "t", firestore: cloud.firestore() }), logger: quiet });
  const laptop = await mk().init();
  const kaggle = await mk().init();

  await laptop.addProvider({ id: "groq", name: "Groq", baseUrl: "http://127.0.0.1:1/v1" });
  await laptop.addKeys("groq", ["gsk_laptop_secret_1234"]);
  await settle();
  assert.ok(kaggle.providers.has("groq"), "the provider appears on the other machine");
  const key = (kaggle.keysByProvider.get("groq") || [])[0];
  assert.equal(kaggle.secretFor(key), "gsk_laptop_secret_1234", "same master key decrypts it");
  assert.ok(!cloud.dump().includes("laptop_secret"), "Firestore never sees the plain key");

  await kaggle.updateKey(key.id, { enabled: false });
  await settle();
  assert.equal(laptop.keysById.get(key.id).enabled, false, "changes flow back");

  const { client, key: ck } = await kaggle.createClient({ label: "agent" });
  await settle();
  assert.ok(laptop.authenticate({ headers: { authorization: `Bearer ${ck}` }, socket: {} }), "client keys work on every machine");
  assert.ok(!cloud.dump().includes(ck), "client keys are stored hashed");

  await laptop.deleteClient(client.id);
  await settle();
  assert.ok(!kaggle.clients.has(client.id));
  await laptop.close();
  await kaggle.close();
});

test("firestore store: a machine with the wrong master key cannot join", async () => {
  const cloud = new FakeCloud();
  const first = await new App({ config: cfg({ dataDir: tmpDir() }), store: new FirestoreStore({ firestore: cloud.firestore() }), logger: quiet }).init();
  await first.close();
  await assert.rejects(new App({ config: cfg({ dataDir: tmpDir(), masterKey: "oops" }), store: new FirestoreStore({ firestore: cloud.firestore() }), logger: quiet }).init(), /does not match/);
});

test("firestore store: separate namespaces do not mix", async () => {
  const cloud = new FakeCloud();
  const a = await new App({ config: cfg({ dataDir: tmpDir() }), store: new FirestoreStore({ namespace: "a", firestore: cloud.firestore() }), logger: quiet }).init();
  const b = await new App({ config: cfg({ dataDir: tmpDir() }), store: new FirestoreStore({ namespace: "b", firestore: cloud.firestore() }), logger: quiet }).init();
  await a.addProvider({ id: "only-a", name: "A", baseUrl: "http://127.0.0.1:1/v1" });
  await settle();
  assert.ok(!b.providers.has("only-a"));
  await a.close();
  await b.close();
});

test("firestore store: gives up with a clear message when Firebase never answers", async () => {
  const silent = { collection: () => ({ doc: () => ({}), onSnapshot: () => () => {} }) };
  const store = new FirestoreStore({ firestore: silent, initTimeoutMs: 80 });
  await assert.rejects(new App({ config: cfg({ dataDir: tmpDir() }), store, logger: quiet }).init(), /Could not reach Firebase/);
});

test("firestore store: a permission error from Firebase fails init immediately", async () => {
  const denied = { collection: () => ({ doc: () => ({}), onSnapshot: (ok, err) => { queueMicrotask(() => err(new Error("7 PERMISSION_DENIED: Missing or insufficient permissions."))); return () => {}; } }) };
  const store = new FirestoreStore({ firestore: denied });
  await assert.rejects(new App({ config: cfg({ dataDir: tmpDir() }), store, logger: quiet }).init(), /PERMISSION_DENIED/);
});

test("tunnel: the public URL is published through Firebase so other machines can see it", async () => {
  const cloud = new FakeCloud();
  const mk = (instance) => new App({ config: cfg({ dataDir: tmpDir(), instance }), store: new FirestoreStore({ firestore: cloud.firestore() }), logger: quiet });
  const laptop = await mk("laptop").init();
  const kaggle = await mk("kaggle").init();
  kaggle.setTunnel({ state: "connected", url: "https://abc.trycloudflare.com" });
  await settle();
  const seen = laptop.publicState().instances;
  assert.deepEqual(seen.map((i) => [i.instance, i.url]), [["kaggle", "https://abc.trycloudflare.com"]]);
  await laptop.close();
  await kaggle.close();
});

import test from "node:test";
import assert from "node:assert/strict";
import { Vault, sha256, safeEqual } from "../src/crypto.js";
import { Pool, cooldownFromHeaders } from "../src/core/pool.js";
import { parseDuration, globToRegExp, matchesAny } from "../src/util.js";
import { Limiter } from "../src/core/stats.js";

test("vault seals and opens, and binds ciphertext to its record", () => {
  const v = Vault.derive("pass", Vault.newSalt());
  const sealed = v.seal("sk-secret-123", "k_1");
  assert.ok(!sealed.includes("sk-secret-123"));
  assert.equal(v.open(sealed, "k_1"), "sk-secret-123");
  assert.throws(() => v.open(sealed, "k_2"), "ciphertext must not open under another record id");
  const tampered = sealed.slice(0, -4) + "AAAA";
  assert.throws(() => v.open(tampered, "k_1"));
  const other = Vault.derive("other", Vault.newSalt());
  assert.throws(() => other.open(sealed, "k_1"));
});

test("hashing helpers", () => {
  assert.equal(sha256("a").length, 64);
  assert.ok(safeEqual("abc", "abc"));
  assert.ok(!safeEqual("abc", "abd"));
});

test("parseDuration understands the formats vendors use", () => {
  assert.equal(parseDuration("30"), 30000);
  assert.equal(parseDuration("1.5"), 1500);
  assert.equal(parseDuration("250ms"), 250);
  assert.equal(parseDuration("2m59.5s"), 179500);
  assert.equal(parseDuration("1h"), 3600000);
  assert.equal(parseDuration("garbage"), null);
  const now = Date.parse("2030-01-01T00:00:00Z");
  assert.equal(parseDuration("Tue, 01 Jan 2030 00:00:10 GMT", now), 10000);
});

test("cooldownFromHeaders reads retry-after and reset headers", () => {
  const h = (o) => ({ get: (k) => o[k] ?? null });
  assert.equal(cooldownFromHeaders(h({ "retry-after": "12" })), 12000);
  assert.equal(cooldownFromHeaders(h({ "retry-after-ms": "750" })), 750);
  assert.equal(cooldownFromHeaders(h({ "x-ratelimit-reset-requests": "1m30s" })), 90000);
  const now = 1_900_000_000_000;
  assert.equal(cooldownFromHeaders(h({ "x-ratelimit-reset": String(now + 5000) }), now), 5000);
  assert.equal(cooldownFromHeaders(h({})), null);
});

test("glob patterns", () => {
  assert.ok(globToRegExp("openrouter/*").test("openrouter/x/y"));
  assert.ok(!globToRegExp("fast").test("fast2"));
  assert.ok(matchesAny([], "anything"));
  assert.ok(!matchesAny(["a"], "b"));
});

test("limiter allows rpm requests per minute", () => {
  const l = new Limiter();
  assert.equal(l.check("c", 2, 1000), 0);
  assert.equal(l.check("c", 2, 1001), 0);
  assert.ok(l.check("c", 2, 1002) > 0);
  assert.equal(l.check("c", 2, 62_000), 0);
  assert.equal(l.check("x", 0), 0);
});

function makePool(n = 3) {
  const keys = Array.from({ length: n }, (_, i) => ({ id: `k${i}`, enabled: true }));
  let t = 1_000_000;
  const disabled = [];
  const pool = new Pool({ getKeys: () => keys, onDisable: (id, why) => disabled.push([id, why]), now: () => t });
  return { pool, keys, disabled, tick: (ms) => (t += ms) };
}

test("pool: round robin rotates the starting key", () => {
  const { pool } = makePool(3);
  const first = [0, 1, 2, 3].map(() => pool.pick("p", "m")[0].id);
  assert.deepEqual(first, ["k0", "k1", "k2", "k0"]);
});

test("pool: 429 cools the key for that model only, then recovers", () => {
  const { pool, tick } = makePool(2);
  pool.fail("k0", "m1", "p", { kind: "ratelimit", status: 429, retryAfterMs: 10_000 });
  assert.ok(!pool.pick("p", "m1").some((k) => k.id === "k0"));
  assert.ok(pool.pick("p", "m2").some((k) => k.id === "k0"), "other models are unaffected");
  tick(10_001);
  assert.ok(pool.pick("p", "m1").some((k) => k.id === "k0"));
});

test("pool: 429 on three models escalates to the whole key", () => {
  const { pool } = makePool(2);
  for (const m of ["a", "b", "c"]) pool.fail("k0", m, "p", { kind: "ratelimit", status: 429, retryAfterMs: 60_000 });
  assert.ok(!pool.pick("p", "brand-new-model").some((k) => k.id === "k0"));
});

test("pool: 401 disables, 402 cools everything for an hour", () => {
  const { pool, disabled, tick } = makePool(2);
  pool.fail("k0", "m", "p", { kind: "auth", status: 401 });
  assert.equal(disabled[0][0], "k0");
  pool.fail("k1", "m", "p", { kind: "quota", status: 402 });
  assert.equal(pool.pick("p", "other").length, 2 - 1, "k1 is cooling (k0 still listed as enabled in this fake)");
  tick(3_600_001);
  assert.equal(pool.pick("p", "other").length, 2);
});

test("pool: repeated server failures open the provider breaker", () => {
  const { pool, tick } = makePool(1);
  assert.ok(!pool.breakerOpen("p"));
  for (let i = 0; i < 3; i++) pool.providerFail("p");
  assert.ok(pool.breakerOpen("p"));
  tick(16_000);
  assert.ok(!pool.breakerOpen("p"));
  pool.providerOk("p");
});

test("pool: strategies", () => {
  const { pool, tick } = makePool(3);
  pool.ok("k0");
  tick(10);
  pool.ok("k1");
  assert.equal(pool.pick("p", "m", "least-used")[0].id, "k2");
  assert.equal(pool.pick("p", "m", "priority")[0].id, "k0");
});

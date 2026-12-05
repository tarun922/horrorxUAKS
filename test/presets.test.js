import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PRESETS, GROUPS, CHECKED_ON } from "../src/providers/presets.js";
import { App, cleanBaseUrl } from "../src/app.js";
import { FileStore } from "../src/store/file.js";
import { loadConfig } from "../src/config.js";
import { tmpDir } from "../testkit/helpers.js";
import { render } from "../scripts/gen-providers-doc.mjs";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

test("presets: ids are unique, grouped, and carry the fields the UI shows", () => {
  const ids = PRESETS.map((p) => p.id);
  assert.equal(new Set(ids).size, ids.length, "duplicate preset id");
  for (const p of PRESETS) {
    assert.ok(GROUPS.includes(p.group), `${p.id}: unknown group ${p.group}`);
    assert.ok(p.name, `${p.id}: no name`);
    assert.equal(typeof p.verified, "boolean");
    assert.equal(typeof p.free, "boolean");
    assert.match(p.id, /^[a-z0-9][a-z0-9-]{0,31}$/, `${p.id}: not a valid provider id`);
    if (p.keyUrl) assert.match(p.keyUrl, /^https:\/\//, `${p.id}: key page must be https`);
    if (p.authStyle !== "none" && p.id !== "custom") assert.ok(p.keyUrl || p.note, `${p.id}: tell people where to get a key`);
  }
  assert.match(CHECKED_ON, /^\d{4}-\d{2}-\d{2}$/);
});

test("presets: the providers people asked for are there with the documented URLs", () => {
  const by = Object.fromEntries(PRESETS.map((p) => [p.id, p]));
  assert.equal(by.aihubmix.baseUrl, "https://aihubmix.com/v1");
  assert.equal(by["xiaomi-mimo"].baseUrl, "https://api.xiaomimimo.com/v1");
  assert.equal(by.groq.baseUrl, "https://api.groq.com/openai/v1");
  assert.equal(by.xai.baseUrl, "https://api.x.ai/v1");
  assert.equal(by.novita.baseUrl, "https://api.novita.ai/openai/v1", "base + /chat/completions must be the documented endpoint");
  assert.equal(by.zai.baseUrl, "https://api.z.ai/api/paas/v4");
  assert.notEqual(by.zai.baseUrl, by["zai-coding"].baseUrl, "general and Coding Plan keys use different endpoints");
});

test("presets: every preset can be added, templated URLs are refused until filled in", async () => {
  const dir = tmpDir();
  const app = await new App({ config: { ...loadConfig({}), dataDir: dir, masterKey: "m", adminToken: "a" }, store: new FileStore({ dir }), logger: { error() {}, log() {} } }).init();
  for (const p of PRESETS) {
    if (p.baseUrl.includes("{")) {
      await assert.rejects(app.addProvider({ preset: p.id }), /placeholder/, `${p.id} should ask for the placeholder to be replaced`);
      const filled = await app.addProvider({ preset: p.id, id: `${p.id}-x`.slice(0, 32), baseUrl: p.baseUrl.replace(/\{[A-Z_]+\}/g, "abc123") });
      assert.ok(!filled.baseUrl.includes("%7B"));
    } else if (!p.baseUrl) {
      await assert.rejects(app.addProvider({ preset: p.id, name: "My own" }), /valid URL/);
      const own = await app.addProvider({ preset: p.id, name: "My own", baseUrl: "https://example.test/v1" });
      assert.equal(own.baseUrl, "https://example.test/v1");
    } else {
      const added = await app.addProvider({ preset: p.id });
      assert.equal(added.baseUrl, cleanBaseUrl(p.baseUrl));
      assert.equal(added.authStyle, p.authStyle || "bearer");
      assert.ok(new URL(added.baseUrl + "/chat/completions").pathname.endsWith("/chat/completions"));
    }
  }
  assert.ok(app.providers.size >= PRESETS.length);
  await app.close();
});

test("docs/PROVIDERS.md is generated from the presets and is up to date", () => {
  assert.equal(fs.readFileSync(path.join(root, "docs", "PROVIDERS.md"), "utf8"), render(), "run: node scripts/gen-providers-doc.mjs");
});

test("the guide and README link to files that exist", () => {
  for (const f of ["README.md", "docs/GUIDE.md"]) {
    const text = fs.readFileSync(path.join(root, f), "utf8");
    for (const m of text.matchAll(/\]\((?!https?:|#|mailto:)([^)#\s]+)/g)) {
      assert.ok(fs.existsSync(path.join(root, path.dirname(f), m[1])), `${f} links to missing file ${m[1]}`);
    }
  }
});

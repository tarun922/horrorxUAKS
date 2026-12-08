import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { tmpDir } from "../testkit/helpers.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const haveDeps = fs.existsSync(path.join(root, "site", "node_modules", "marked"));
const skip = haveDeps ? false : "site dependencies are not installed (run: npm ci --prefix site)";

test("the website builds, every link resolves, and the landing page has its heading", { skip }, () => {
  const out = tmpDir();
  const r = spawnSync(process.execPath, ["site/build.mjs"], { cwd: root, encoding: "utf8", env: { ...process.env, SITE_OUT: out, GITHUB_REPOSITORY: "acme/horrorx-uaks", SITE_URL: "" } });
  assert.equal(r.status, 0, r.stderr + r.stdout);
  const home = fs.readFileSync(path.join(out, "index.html"), "utf8");
  assert.match(home, /<h1[^>]*>Make any agent work infinitely<\/h1>/);
  assert.match(home, /<title>horrorxUAKS: Make any agent work infinitely<\/title>/);
  for (const letter of "ABCDEFGHIJKLMNOPQRSTUVWXYZ") assert.ok(home.includes(`class="az-letter" aria-hidden="true">${letter}<`), `the A to Z list lacks ${letter}`);

  const pages = fs.readdirSync(path.join(out, "docs"));
  assert.ok(pages.length >= 24, `only ${pages.length} docs pages`);
  for (const p of pages) assert.ok(fs.existsSync(path.join(out, "docs", p, "index.html")), `${p} has no index.html`);

  const index = JSON.parse(fs.readFileSync(path.join(out, "search-index.json"), "utf8"));
  assert.ok(index.length > 100);
  assert.ok(index.every((e) => e.t && e.h && e.u));
  assert.ok(index.some((e) => e.u.startsWith("docs/firebase/#") && /really in Firebase/i.test(e.h)));

  const sitemap = fs.readFileSync(path.join(out, "sitemap.xml"), "utf8");
  assert.match(sitemap, /<loc>https:\/\/acme\.github\.io\/horrorx-uaks\/docs\/getting-started\/<\/loc>/);
  assert.ok(fs.existsSync(path.join(out, "404.html")));
  assert.ok(fs.existsSync(path.join(out, "assets", "og.png")));

  const all = [home, ...pages.map((p) => fs.readFileSync(path.join(out, "docs", p, "index.html"), "utf8"))].join("\n");
  assert.ok(!all.includes("OWNER/REPO"), "a placeholder reached the built site");
  assert.match(all, /https:\/\/github\.com\/acme\/horrorx-uaks/);
  assert.ok(!/(?:href|src)="\//.test(home), "the landing page must use relative links so it works under /repo-name/");
});

test("the build fails loudly on a broken link", { skip }, () => {
  const out = tmpDir();
  const bad = path.join(root, "docs", "zz-broken-test.md");
  const nav = path.join(root, "site", "nav.mjs");
  const navBackup = fs.readFileSync(nav, "utf8");
  try {
    fs.writeFileSync(bad, "# Broken\n\nSee [nowhere](does-not-exist.md).\n");
    fs.writeFileSync(nav, navBackup.replace('{ src: "docs/faq.md", slug: "faq" },', '{ src: "docs/faq.md", slug: "faq" },\n      { src: "docs/zz-broken-test.md", slug: "zz" },'));
    const r = spawnSync(process.execPath, ["site/build.mjs"], { cwd: root, encoding: "utf8", env: { ...process.env, SITE_OUT: out } });
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /broken link "does-not-exist\.md"/);
  } finally {
    fs.rmSync(bad, { force: true });
    fs.writeFileSync(nav, navBackup);
  }
});

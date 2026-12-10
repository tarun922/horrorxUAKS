import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { VERSION } from "../src/app.js";
import { NAV } from "../site/nav.mjs";
import { setRepo } from "../scripts/set-repo.mjs";
import { tmpDir } from "../testkit/helpers.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
const exists = (f) => fs.existsSync(path.join(root, f));

test("the files a public repository is expected to have are there", () => {
  for (const f of [
    "README.md", "LICENSE", "CONTRIBUTING.md", "CODE_OF_CONDUCT.md", "SECURITY.md", "SUPPORT.md", "CHANGELOG.md",
    ".github/PULL_REQUEST_TEMPLATE.md", ".github/dependabot.yml", ".github/workflows/ci.yml", ".github/workflows/pages.yml",
    ".github/ISSUE_TEMPLATE/config.yml", ".github/ISSUE_TEMPLATE/bug_report.yml", ".github/ISSUE_TEMPLATE/feature_request.yml", ".github/ISSUE_TEMPLATE/provider_request.yml",
    ".editorconfig", ".gitattributes", ".gitignore", "docs/maintaining.md",
  ]) assert.ok(exists(f), `${f} is missing`);
  assert.match(read("LICENSE"), /MIT License/);
  assert.match(read("CODE_OF_CONDUCT.md"), /Contributor Covenant/);
  assert.match(read(".github/workflows/pages.yml"), /pages: write/);
  assert.match(read(".github/workflows/pages.yml"), /id-token: write/);
  assert.match(read(".github/workflows/pages.yml"), /actions\/deploy-pages@/);
  assert.match(read(".gitignore"), /firebase-service-account/);
});

test("every relative link in the Markdown files points at a file that exists", () => {
  const files = ["README.md", "CONTRIBUTING.md", "SECURITY.md", "SUPPORT.md", "CHANGELOG.md", "CODE_OF_CONDUCT.md", ".github/PULL_REQUEST_TEMPLATE.md", ...fs.readdirSync(path.join(root, "docs")).filter((f) => f.endsWith(".md")).map((f) => `docs/${f}`)];
  for (const f of files) {
    for (const m of read(f).matchAll(/\]\((?!https?:|mailto:|#)([^)#\s]+)/g)) {
      assert.ok(exists(path.join(path.dirname(f), m[1])), `${f} links to missing ${m[1]}`);
    }
  }
});

test("the version is the same everywhere", () => {
  const pkg = JSON.parse(read("package.json"));
  assert.equal(pkg.version, VERSION, "package.json and src/app.js disagree");
  assert.equal(pkg.license, "MIT");
  assert.match(read("CHANGELOG.md"), new RegExp(`## ${VERSION.replace(/\./g, "\\.")} - \\d{4}-\\d{2}-\\d{2}`));
  assert.match(read("CHANGELOG.md"), /## Unreleased/);
});

test("every documentation page is in the site navigation, and every navigation entry exists", () => {
  const listed = new Set(NAV.flatMap((g) => g.items.map((i) => i.src)));
  for (const src of listed) assert.ok(exists(src), `site/nav.mjs lists missing ${src}`);
  for (const f of fs.readdirSync(path.join(root, "docs")).filter((f) => f.endsWith(".md") && f !== "README.md")) {
    assert.ok(listed.has(`docs/${f}`), `docs/${f} is not listed in site/nav.mjs, so it would never appear on the website`);
  }
  const slugs = NAV.flatMap((g) => g.items.map((i) => i.slug));
  assert.equal(new Set(slugs).size, slugs.length, "duplicate page slug");
  assert.ok(read("docs/README.md").includes("getting-started.md"));
});

test("docs mention only commands and files that exist", () => {
  const cli = read("bin/uaks.js");
  for (const cmd of ["init", "start", "doctor", "verify", "migrate", "presets", "provider", "key", "client", "status", "tunnel"]) {
    assert.match(read("docs/cli.md"), new RegExp("`" + cmd + "[ `]"), `docs/cli.md does not document "${cmd}"`);
    assert.ok(cli.includes(`case "${cmd}"`), `bin/uaks.js has no "${cmd}" command`);
  }
  for (const v of ["UAKS_MASTER_KEY", "UAKS_ADMIN_TOKEN", "UAKS_PORT", "UAKS_HOST", "UAKS_DATA_DIR", "UAKS_STORE", "UAKS_NAMESPACE", "UAKS_REQUIRE_FIREBASE", "UAKS_TUNNEL_TOKEN", "UAKS_PUBLIC_URL", "UAKS_CLOUDFLARED", "UAKS_ADMIN_VIA_TUNNEL", "UAKS_INSTANCE", "UAKS_NO_AUTO_IMPORT", "UAKS_LOCAL_MASTER_KEY"]) {
    assert.ok(read("docs/configuration.md").includes(v), `docs/configuration.md does not mention ${v}`);
  }
});

test("set-repo replaces the placeholders, handles user sites, and refuses bad input", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "uaks-setrepo-"));
  try {
    fs.mkdirSync(path.join(dir, "docs"));
    fs.mkdirSync(path.join(dir, "node_modules"));
    fs.writeFileSync(path.join(dir, "README.md"), "git clone https://github.com/OWNER/REPO.git\nSee https://OWNER.github.io/REPO/ now.\n");
    fs.writeFileSync(path.join(dir, "docs", "a.md"), "[x](https://github.com/OWNER/REPO/issues)\n");
    fs.writeFileSync(path.join(dir, "node_modules", "skip.md"), "OWNER/REPO\n");
    fs.writeFileSync(path.join(dir, "notes.txt"), "no placeholder here\n");
    const changed = setRepo(dir, "Acme-Dev/horror-uaks");
    assert.deepEqual(changed.sort(), ["README.md", "docs/a.md"]);
    assert.equal(fs.readFileSync(path.join(dir, "README.md"), "utf8"), "git clone https://github.com/Acme-Dev/horror-uaks.git\nSee https://acme-dev.github.io/horror-uaks/ now.\n");
    assert.equal(fs.readFileSync(path.join(dir, "node_modules", "skip.md"), "utf8"), "OWNER/REPO\n");
    assert.deepEqual(setRepo(dir, "Acme-Dev/horror-uaks"), [], "a second run finds nothing to change");
    assert.deepEqual(setRepo(dir, "acme/uaks", "Acme-Dev/horror-uaks").sort(), ["README.md", "docs/a.md"], "--from changes it later");
    fs.writeFileSync(path.join(dir, "site.md"), "https://OWNER.github.io/REPO/\n");
    setRepo(dir, "acme/acme.github.io");
    assert.equal(fs.readFileSync(path.join(dir, "site.md"), "utf8"), "https://acme.github.io/\n");
    // the tool and the site builder keep their placeholders on purpose
    fs.mkdirSync(path.join(dir, "scripts"));
    fs.mkdirSync(path.join(dir, "site"));
    fs.writeFileSync(path.join(dir, "scripts", "set-repo.mjs"), 'const from = "OWNER/REPO";\n');
    fs.writeFileSync(path.join(dir, "site", "build.mjs"), 'md.replaceAll("OWNER/REPO", repo);\n');
    fs.writeFileSync(path.join(dir, "late.md"), "OWNER/REPO\n");
    setRepo(dir, "acme/uaks");
    assert.equal(fs.readFileSync(path.join(dir, "scripts", "set-repo.mjs"), "utf8"), 'const from = "OWNER/REPO";\n');
    assert.equal(fs.readFileSync(path.join(dir, "site", "build.mjs"), "utf8"), 'md.replaceAll("OWNER/REPO", repo);\n');
    assert.equal(fs.readFileSync(path.join(dir, "late.md"), "utf8"), "acme/uaks\n");
    assert.throws(() => setRepo(dir, "not a repo"), /owner\/name/);
    assert.throws(() => setRepo(dir, "../../etc/passwd"), /owner\/name/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

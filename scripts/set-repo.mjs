#!/usr/bin/env node
// Replaces the OWNER/REPO placeholders everywhere with your real GitHub repository.
//   node scripts/set-repo.mjs your-name/your-repo
//   node scripts/set-repo.mjs new-owner/new-repo --from old-owner/old-repo     (to change it later)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const TEXT = new Set([".md", ".json", ".yml", ".yaml", ".mjs", ".js", ".html", ".css", ".txt", ".py"]);
const SKIP = new Set([".git", "node_modules", "dist"]);
// files that contain the placeholder on purpose (the tool itself, the site builder's fallback, and test fixtures)
const KEEP = new Set(["scripts/set-repo.mjs", "site/build.mjs", "test/repo.test.js", "test/site.test.js"]);
const VALID = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/[A-Za-z0-9._-]{1,100}$/;

export function setRepo(root, to, from = "OWNER/REPO") {
  if (!VALID.test(to)) throw new Error(`"${to}" is not a GitHub repository name. Use the form owner/name.`);
  if (!VALID.test(from)) throw new Error(`"${from}" is not a repository name. Use the form owner/name.`);
  const [fo, fr] = from.split("/");
  const [no, nr] = to.split("/");
  const userSite = nr.toLowerCase() === `${no.toLowerCase()}.github.io`;
  const pagesFrom = new RegExp(`${fo.toLowerCase()}\\.github\\.io/${fr.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/?`, "gi");
  const pagesTo = userSite ? `${no.toLowerCase()}.github.io/` : `${no.toLowerCase()}.github.io/${nr}/`;
  const changed = [];
  (function walk(dir) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (SKIP.has(e.name)) continue;
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (TEXT.has(path.extname(e.name)) && !KEEP.has(path.relative(root, p).split(path.sep).join("/"))) {
        const before = fs.readFileSync(p, "utf8");
        const after = before.replaceAll(from, to).replace(pagesFrom, (m) => (m.endsWith("/") ? pagesTo : pagesTo.replace(/\/$/, "")));
        if (after !== before) {
          fs.writeFileSync(p, after);
          changed.push(path.relative(root, p).split(path.sep).join("/"));
        }
      }
    }
  })(root);
  return changed;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const fromAt = args.indexOf("--from");
  const from = fromAt >= 0 ? args[fromAt + 1] : "OWNER/REPO";
  const to = args.find((a, i) => !a.startsWith("--") && args[i - 1] !== "--from");
  if (!to) {
    console.error("Usage: node scripts/set-repo.mjs owner/name [--from old-owner/old-name]");
    process.exit(1);
  }
  try {
    const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
    const changed = setRepo(root, to, from);
    if (!changed.length) {
      console.error(`Nothing to replace: no file mentions ${from}. If the repository name was set before, pass the old one with --from.`);
      process.exit(1);
    }
    console.log(`Updated ${changed.length} files for ${to}:\n  ${changed.join("\n  ")}`);
    console.log("\nNext: review with git diff, commit, push, then enable Pages (docs/maintaining.md).");
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}

/** SKILL.md files under <dataDir>/skills, found by search and read on demand */
import fs from "node:fs";
import path from "node:path";

const cache = new Map(); // dir -> { stamp, list }

export function listSkills(dir) {
  let stamp = 0;
  try {
    stamp = fs.statSync(dir).mtimeMs; // changes whenever a skill folder is added or removed
  } catch {
    return [];
  }
  const hit = cache.get(dir);
  if (hit?.stamp === stamp) return hit.list;
  const list = readAll(dir);
  cache.set(dir, { stamp, list });
  return list;
}

function readAll(dir) {
  let names = [];
  try {
    names = fs.readdirSync(dir);
  } catch {
    return [];
  }
  return names.flatMap((name) => {
    try {
      const text = fs.readFileSync(path.join(dir, name, "SKILL.md"), "utf8");
      return [{ name, description: (text.match(/^description:\s*(.+)$/m)?.[1] || "").replace(/^["']|["']$/g, "").slice(0, 200) }];
    } catch {
      return [];
    }
  });
}

export function searchSkills(dir, query) {
  const words = String(query).toLowerCase().split(/\W+/).filter((w) => w.length > 2);
  const score = (s) => words.filter((w) => `${s.name} ${s.description}`.toLowerCase().includes(w)).length;
  return listSkills(dir).map((s) => [score(s), s]).filter(([n]) => n).sort((a, b) => b[0] - a[0]).slice(0, 8).map(([, s]) => s);
}

export function readSkill(dir, name) {
  if (!/^[\w.-]+$/.test(name) || name.startsWith(".")) throw new Error("Unknown skill.");
  return fs.readFileSync(path.join(dir, name, "SKILL.md"), "utf8");
}

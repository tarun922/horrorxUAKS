/** copies SKILL.md files from a GitHub repository into <dataDir>/skills */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);

export async function installSkills(dataDir, repo, filter = "", progress = () => {}) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error("Give the repository as owner/repo.");
  const dest = path.join(dataDir, "skills");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "skills-"));
  try {
    progress({ step: "Downloading", done: 0, total: 0 });
    const res = await fetch(`https://codeload.github.com/${repo}/tar.gz/HEAD`, { signal: AbortSignal.timeout(120_000) });
    if (!res.ok) throw new Error(`Download failed: HTTP ${res.status}`);
    const parts = [];
    let bytes = 0;
    for await (const c of res.body) {
      parts.push(c);
      bytes += c.length;
      progress({ step: `Downloading ${(bytes / 1048576).toFixed(1)} MB`, done: 0, total: 0 });
    }
    await fs.promises.writeFile(path.join(tmp, "r.tgz"), Buffer.concat(parts));
    progress({ step: "Unpacking", done: 0, total: 0 });
    await run("tar", ["-xzf", "r.tgz"], { cwd: tmp });
    let count = 0;
    // only regular SKILL.md files are copied: no scripts, no links
    const found = (await fs.promises.readdir(tmp, { recursive: true })).filter((r) => path.basename(r) === "SKILL.md");
    let seen = 0;
    for (const rel of found) {
      progress({ step: "Copying skills", done: ++seen, total: found.length });
      if (!(await fs.promises.lstat(path.join(tmp, rel))).isFile()) continue;
      const name = path.basename(path.dirname(rel)).replace(/[^\w.-]/g, "-");
      if (name.startsWith(".") || !name.includes(filter) || fs.existsSync(path.join(dest, name))) continue;
      await fs.promises.mkdir(path.join(dest, name), { recursive: true });
      await fs.promises.copyFile(path.join(tmp, rel), path.join(dest, name, "SKILL.md"));
      count++;
    }
    return { count, dest };
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

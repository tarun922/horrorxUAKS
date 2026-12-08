// Regenerates docs/providers.md from src/providers/presets.js so the list and the code never drift apart.
//   node scripts/gen-providers-doc.mjs          write the file
//   node scripts/gen-providers-doc.mjs --check  exit 1 if the file is out of date
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PRESETS, GROUPS, CHECKED_ON } from "../src/providers/presets.js";

export function render() {
  const esc = (s) => String(s ?? "").replace(/\|/g, "\\|");
  const out = [];
  out.push("# Providers");
  out.push("");
  out.push("Every provider below is a built-in preset in the **Add provider** form (or `node bin/uaks.js provider add <preset>`). This page is generated from `src/providers/presets.js`; do not edit it by hand.");
  out.push("");
  out.push(`- **Checked** means the base URL was compared with the provider's own documentation on ${CHECKED_ON}. **From memory** means it was not re-checked: if requests return 404, open the provider's docs, copy the base URL, and edit it in the UI.`);
  out.push("- A base URL is the address that comes right before `/chat/completions`.");
  out.push("- **Free** means a free tier or free models exist. Limits change often, so read the provider's page before you rely on it.");
  out.push("- Example model names are only hints. Use **Refresh models** in the UI to see what a provider really serves.");
  out.push("");
  out.push(`${PRESETS.length} presets, ${PRESETS.filter((p) => p.free).length} with a free tier, ${PRESETS.filter((p) => p.verified).length} with a checked base URL.`);
  for (const g of GROUPS) {
    const list = PRESETS.filter((p) => p.group === g);
    if (!list.length) continue;
    out.push("", `## ${g}`, "");
    out.push("| Preset | Provider | Base URL | Get a key | Example model | Free | URL |");
    out.push("|---|---|---|---|---|---|---|");
    for (const p of list) {
      out.push(`| \`${p.id}\` | ${esc(p.name)} | \`${esc(p.baseUrl || "your own URL")}\` | ${p.keyUrl ? `[page](${p.keyUrl})` : (p.authStyle === "none" ? "no key" : "-")} | ${p.example ? `\`${esc(p.example)}\`` : "-"} | ${p.free ? "yes" : "no"} | ${p.verified ? "checked" : "from memory"} |`);
    }
    const notes = list.filter((p) => p.note || p.needs);
    if (notes.length) {
      out.push("");
      for (const p of notes) out.push(`- **${p.name}:** ${[p.note, p.needs].filter(Boolean).join(" ")}`);
    }
  }
  out.push("", "## Something missing?", "", "Pick **Custom**, paste the base URL and your keys. Anything that serves `/chat/completions` in the OpenAI format works: another gateway, a company proxy, or your own notebook behind a tunnel. Providers that only speak their own protocol (for example Azure OpenAI with its deployment paths, or native Anthropic `/v1/messages`) are not supported yet.", "");
  return out.join("\n");
}

const file = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "docs", "providers.md");
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const text = render();
  if (process.argv.includes("--check")) {
    const cur = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
    if (cur !== text) {
      console.error("docs/providers.md is out of date. Run: node scripts/gen-providers-doc.mjs");
      process.exit(1);
    }
    console.log("docs/providers.md is up to date.");
  } else {
    fs.writeFileSync(file, text);
    console.log(`wrote ${file} (${PRESETS.length} presets)`);
  }
}

#!/usr/bin/env node
// Builds the horrorxUAKS website into site/dist from the Markdown in this repository.
//   npm ci --prefix site && node site/build.mjs
// Environment: GITHUB_REPOSITORY (owner/name) and SITE_URL (https://...) are picked up automatically in GitHub Actions.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Marked, Renderer } from "marked";
import hljs from "highlight.js/lib/core";
import bash from "highlight.js/lib/languages/bash";
import json from "highlight.js/lib/languages/json";
import javascript from "highlight.js/lib/languages/javascript";
import python from "highlight.js/lib/languages/python";
import yaml from "highlight.js/lib/languages/yaml";
import ini from "highlight.js/lib/languages/ini";
import diff from "highlight.js/lib/languages/diff";
import { NAV } from "./nav.mjs";
import { landingBody } from "./landing.mjs";
import { PRESETS, GROUPS } from "../src/providers/presets.js";

hljs.registerLanguage("bash", bash);
hljs.registerLanguage("json", json);
hljs.registerLanguage("javascript", javascript);
hljs.registerLanguage("python", python);
hljs.registerLanguage("yaml", yaml);
hljs.registerLanguage("ini", ini);
hljs.registerLanguage("diff", diff);
const LANG_ALIAS = { sh: "bash", shell: "bash", zsh: "bash", js: "javascript", mjs: "javascript", py: "python", yml: "yaml", env: "ini", jsonc: "json", toml: "ini" };

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "..");
const dist = process.env.SITE_OUT ? path.resolve(process.env.SITE_OUT) : path.join(here, "dist");
const config = JSON.parse(fs.readFileSync(path.join(here, "site.config.json"), "utf8"));

// ---------- settings ----------
const repo = process.env.GITHUB_REPOSITORY || config.repo;
const [owner, repoName] = repo.split("/");
const branch = config.branch || "main";
let siteUrl = (process.env.SITE_URL || config.siteUrl || "").replace(/\/+$/, "");
if (!siteUrl && process.env.GITHUB_REPOSITORY) siteUrl = repoName === `${owner}.github.io` ? `https://${owner}.github.io` : `https://${owner}.github.io/${repoName}`;
const repoUrl = `https://github.com/${repo}`;
const problems = [];
const warnings = [];
if (repo.includes("OWNER")) warnings.push("The repository name is still OWNER/REPO. Run: node scripts/set-repo.mjs your-name/your-repo");

// ---------- helpers ----------
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const stripTags = (s) => String(s).replace(/<[^>]*>/g, "");
const slugify = (s) => String(s).toLowerCase().replace(/&[a-z]+;/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "section";
const posix = (p) => p.split(path.sep).join("/");
const norm = (p) => posix(path.normalize(p));
const rootFor = (depth) => (depth === 0 ? "./" : "../".repeat(depth));
const pngSize = (file) => {
  try {
    const b = fs.readFileSync(file);
    if (b.readUInt32BE(0) === 0x89504e47) return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  } catch {}
  return null;
};

// ---------- load pages ----------
const pages = [];
for (const group of NAV) {
  for (const item of group.items) {
    const file = path.join(repoRoot, item.src);
    if (!fs.existsSync(file)) {
      problems.push(`nav.mjs lists ${item.src}, which does not exist`);
      continue;
    }
    const md = fs.readFileSync(file, "utf8").replaceAll("OWNER/REPO", repo);
    const title = (md.match(/^#\s+(.+)$/m)?.[1] || "").replace(/`/g, "").trim();
    if (!title) problems.push(`${item.src} has no "# Title" line`);
    pages.push({ ...item, group: group.title, md, title });
  }
}
const srcToPage = new Map(pages.map((p) => [norm(p.src), p]));
const assets = new Map(); // dist-relative path -> source file

function describe(md) {
  const m = new Marked();
  for (const t of m.lexer(md)) {
    if (t.type === "paragraph") {
      return t.text.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/[`*_]/g, "").replace(/\s+/g, " ").trim().slice(0, 170);
    }
  }
  return config.description;
}

function render(page) {
  const root = rootFor(2);
  const headings = [];
  const used = new Set();
  let seenH1 = false;
  const marked = new Marked({
    gfm: true,
    renderer: {
      heading({ tokens, depth }) {
        const html = this.parser.parseInline(tokens);
        if (depth === 1 && !seenH1) {
          seenH1 = true;
          return "";
        }
        const plain = stripTags(html).replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");
        let id = slugify(plain);
        for (let n = 2; used.has(id); n++) id = `${slugify(plain)}-${n}`;
        used.add(id);
        if (depth === 2 || depth === 3) headings.push({ depth, id, text: plain });
        return `<h${depth} id="${id}">${html}<a class="anchor" href="#${id}" aria-label="Link to this section">#</a></h${depth}>\n`;
      },
      code({ text, lang }) {
        const raw = (lang || "").split(/\s/)[0].toLowerCase();
        const name = LANG_ALIAS[raw] || raw;
        const html = name && hljs.getLanguage(name) ? hljs.highlight(text, { language: name, ignoreIllegals: true }).value : esc(text);
        const label = name && hljs.getLanguage(name) ? name : "text";
        return `<div class="code"><div class="code-bar"><span class="code-lang">${label}</span><button class="copy" type="button" aria-label="Copy code">Copy</button></div><pre><code>${html}</code></pre></div>\n`;
      },
      link({ href, title, tokens }) {
        const inner = this.parser.parseInline(tokens);
        const t = title ? ` title="${esc(title)}"` : "";
        if (/^(https?:|mailto:)/i.test(href)) return `<a href="${esc(href)}"${t} rel="noopener">${inner}</a>`;
        if (href.startsWith("#")) return `<a href="${esc(href)}"${t}>${inner}</a>`;
        const [rawPath, hash = ""] = href.split("#");
        const target = norm(path.join(path.dirname(page.src), rawPath));
        const frag = hash ? `#${hash}` : "";
        const dest = srcToPage.get(target);
        if (dest) return `<a href="${root}docs/${dest.slug}/${frag}"${t}>${inner}</a>`;
        const abs = path.join(repoRoot, target);
        if (fs.existsSync(abs)) {
          const kind = fs.statSync(abs).isDirectory() ? "tree" : "blob";
          return `<a href="${repoUrl}/${kind}/${branch}/${target}${frag}"${t} rel="noopener">${inner}</a>`;
        }
        problems.push(`${page.src}: broken link "${href}"`);
        return inner;
      },
      image({ href, title, text }) {
        if (/^https?:/i.test(href)) return `<img src="${esc(href)}" alt="${esc(text)}" loading="lazy">`;
        const target = norm(path.join(path.dirname(page.src), href));
        const file = path.join(repoRoot, target);
        if (!fs.existsSync(file)) {
          problems.push(`${page.src}: missing image "${href}"`);
          return esc(text);
        }
        const out = `assets/docs/${path.basename(target)}`;
        assets.set(out, file);
        const size = pngSize(file);
        const dim = size ? ` width="${size.w}" height="${size.h}"` : "";
        return `<img src="${root}${out}" alt="${esc(text)}"${title ? ` title="${esc(title)}"` : ""}${dim} loading="lazy">`;
      },
      table(token) {
        return `<div class="table-wrap">${Renderer.prototype.table.call(this, token)}</div>\n`;
      },
    },
  });
  page.html = marked.parse(page.md);
  page.headings = headings;
  page.description = describe(page.md);
}

// ---------- shared layout pieces ----------
const GH_ICON = '<svg viewBox="0 0 16 16" width="18" height="18" aria-hidden="true" focusable="false"><path fill="currentColor" d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82a7.6 7.6 0 0 1 4 0c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8z"/></svg>';

function head({ root, title, description, url, abs404 = false }) {
  const canonical = siteUrl && url ? `<link rel="canonical" href="${siteUrl}/${url}">` : "";
  const og = siteUrl ? `<meta property="og:image" content="${siteUrl}/assets/og.png"><meta name="twitter:image" content="${siteUrl}/assets/og.png">` : "";
  const base = abs404 ? root : root;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="dark">
<meta name="google-site-verification" content="gZO1EbKRd0gik7xv-1tynl4towo5eINwhQJlUbFuTAM">
<meta name="uaks-root" content="${base}">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
${canonical}
<meta property="og:type" content="website">
<meta property="og:site_name" content="${esc(config.name)}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta name="twitter:card" content="summary_large_image">
${og}
<link rel="icon" href="${base}assets/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="${base}assets/site.css">
</head>`;
}

function topbar(root) {
  return `<header class="top">
  <a class="brand wordmark" href="${root}">horrorX<span>UAKS</span></a>
  <nav class="top-links" id="top-links" aria-label="Main">
    <a href="${root}docs/getting-started/">Docs</a>
    <a href="${root}docs/providers/">Providers</a>
    <a href="${root}docs/recipes/">Recipes</a>
    <a href="${root}docs/changelog/">Changelog</a>
  </nav>
  <div class="top-tools">
    <button class="search-btn" type="button" id="search-open" aria-label="Search the docs">Search <kbd>/</kbd></button>
    <a class="gh" href="${repoUrl}" rel="noopener" aria-label="horrorxUAKS on GitHub">${GH_ICON}</a>
    <button class="menu-btn" type="button" id="menu-open" aria-label="Open navigation" aria-expanded="false" aria-controls="side top-links">Menu</button>
  </div>
</header>`;
}

function footer(root) {
  return `<footer class="site-foot">
  <div>
    <p class="wordmark foot-brand">horrorX<span>UAKS</span></p>
    <p class="muted">HorrorX Unified API Key System. Open source, self-hosted, no telemetry.</p>
  </div>
  <nav aria-label="Footer">
    <a href="${root}docs/getting-started/">Getting started</a>
    <a href="${root}docs/http-api/">HTTP API</a>
    <a href="${root}docs/faq/">FAQ</a>
    <a href="${root}docs/contributing/">Contributing</a>
    <a href="${root}docs/security-policy/">Security policy</a>
    <a href="${root}docs/changelog/">Changelog</a>
    <a href="${repoUrl}" rel="noopener">GitHub</a>
    <a href="${repoUrl}/blob/${branch}/LICENSE" rel="noopener">License</a>
  </nav>
</footer>
<dialog id="search" class="search" aria-label="Search the docs">
  <form method="dialog">
    <input id="q" type="search" placeholder="Search the docs" autocomplete="off" aria-label="Search the docs">
    <ul id="results" role="listbox"></ul>
    <p class="muted search-hint">Press Escape to close. Use the arrow keys and Enter to open a result.</p>
  </form>
</dialog>
<script src="${root}assets/site.js" defer></script>`;
}

function sidebar(root, current) {
  return `<nav class="side" id="side" aria-label="Documentation">
${NAV.map((g) => `  <div class="side-group"><p class="side-title">${esc(g.title)}</p><ul>
${g.items.map((i) => { const p = srcToPage.get(norm(i.src)); return p ? `    <li><a href="${root}docs/${p.slug}/"${p === current ? ' aria-current="page"' : ""}>${esc(p.title)}</a></li>` : ""; }).join("\n")}
  </ul></div>`).join("\n")}
</nav>`;
}

function docPage(page, index) {
  const root = rootFor(2);
  const prev = pages[index - 1];
  const next = pages[index + 1];
  const toc = page.headings.length
    ? `<aside class="toc" aria-label="On this page"><p class="side-title">On this page</p><ul>${page.headings.map((h) => `<li class="d${h.depth}"><a href="#${h.id}">${esc(h.text)}</a></li>`).join("")}</ul></aside>`
    : '<aside class="toc"></aside>';
  const pager = `<nav class="pager" aria-label="Previous and next page">${prev ? `<a class="prev" href="${root}docs/${prev.slug}/"><span>Previous</span>${esc(prev.title)}</a>` : "<span></span>"}${next ? `<a class="next" href="${root}docs/${next.slug}/"><span>Next</span>${esc(next.title)}</a>` : "<span></span>"}</nav>`;
  return `${head({ root, title: `${page.title} | ${config.name}`, description: page.description, url: `docs/${page.slug}/` })}
<body class="doc">
<a class="skip" href="#main">Skip to content</a>
${topbar(root)}
<div class="layout">
${sidebar(root, page)}
<main id="main">
<article class="prose">
<p class="crumb">${esc(page.group)}</p>
<h1>${esc(page.title)}</h1>
${page.html}
<p class="page-foot"><a href="${repoUrl}/edit/${branch}/${page.src}" rel="noopener">Edit this page on GitHub</a></p>
${pager}
</article>
</main>
${toc}
</div>
${footer(root)}
</body>
</html>
`;
}

// ---------- search index ----------
function searchEntries(page) {
  const out = [];
  const parts = page.html.split(/(<h[23] id="[^"]+">)/);
  const clean = (h) => stripTags(h).replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, " ").replace(/#\s/g, " ").trim();
  out.push({ t: page.title, h: page.title, u: `docs/${page.slug}/`, x: clean(parts[0]).slice(0, 420) });
  for (let i = 1; i < parts.length; i += 2) {
    const id = parts[i].match(/id="([^"]+)"/)[1];
    const body = parts[i + 1] || "";
    const heading = clean(body.split("</h")[0].replace(/<a class="anchor".*$/s, ""));
    out.push({ t: page.title, h: heading, u: `docs/${page.slug}/#${id}`, x: clean(body.replace(/^.*?<\/h[23]>/s, "")).slice(0, 420) });
  }
  return out;
}

// ---------- build ----------
fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(path.join(dist, "assets"), { recursive: true });
for (const f of fs.readdirSync(path.join(here, "assets"))) fs.copyFileSync(path.join(here, "assets", f), path.join(dist, "assets", f));
fs.writeFileSync(path.join(dist, ".nojekyll"), "");
// Google Search Console verification files must be served from the site root
for (const f of fs.readdirSync(path.join(here, ".."))) if (/^google[0-9a-f]+\.html$/.test(f)) fs.copyFileSync(path.join(here, "..", f), path.join(dist, f));

pages.forEach(render);
pages.forEach((page, i) => {
  const dir = path.join(dist, "docs", page.slug);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "index.html"), docPage(page, i));
});
for (const [out, file] of assets) {
  fs.mkdirSync(path.dirname(path.join(dist, out)), { recursive: true });
  fs.copyFileSync(file, path.join(dist, out));
}

// landing page
const shotFile = path.join(dist, "assets", "docs", "overview.png");
const shotSize = fs.existsSync(shotFile) ? pngSize(shotFile) : null;
const ctx = { root: "./", repo, repoUrl, branch, config, presets: PRESETS, groups: GROUPS, pages, shot: shotSize ? { src: "assets/docs/overview.png", ...shotSize } : null };
const landing = `${head({ root: "./", title: `${config.name}: ${config.heading}`, description: config.description, url: "" })}
<body class="home">
<a class="skip" href="#main">Skip to content</a>
${topbar("./")}
<main id="main">
${landingBody(ctx)}
</main>
${footer("./")}
</body>
</html>
`;
fs.writeFileSync(path.join(dist, "index.html"), landing);

// 404 (served at any depth, so it needs a fixed base path)
const basePath = siteUrl ? new URL(siteUrl).pathname.replace(/\/?$/, "/") : "/";
fs.writeFileSync(path.join(dist, "404.html"), `${head({ root: basePath, title: `Page not found | ${config.name}`, description: "This page does not exist.", url: "", abs404: true })}
<body class="home">
${topbar(basePath)}
<main id="main" class="notfound"><h1>That page is not here</h1><p class="lead">The address may have changed. Try the <a href="${basePath}docs/getting-started/">docs</a> or search with the <kbd>/</kbd> key.</p></main>
${footer(basePath)}
</body>
</html>
`);

// search index, sitemap, robots
fs.writeFileSync(path.join(dist, "search-index.json"), JSON.stringify(pages.flatMap(searchEntries)));
if (siteUrl) {
  const urls = ["", ...pages.map((p) => `docs/${p.slug}/`)];
  fs.writeFileSync(path.join(dist, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${siteUrl}/${u}</loc></url>`).join("\n")}\n</urlset>\n`);
  fs.writeFileSync(path.join(dist, "robots.txt"), `User-agent: *\nAllow: /\nSitemap: ${siteUrl}/sitemap.xml\n`);
} else fs.writeFileSync(path.join(dist, "robots.txt"), "User-agent: *\nAllow: /\n");

// ---------- checks ----------
const htmlFiles = [];
(function walk(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p);
    else if (e.name.endsWith(".html")) htmlFiles.push(p);
  }
})(dist);
const idCache = new Map();
const idsOf = (file) => {
  if (!idCache.has(file)) idCache.set(file, new Set([...fs.readFileSync(file, "utf8").matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])));
  return idCache.get(file);
};
for (const file of htmlFiles) {
  if (path.basename(file) === "404.html") continue;
  const html = fs.readFileSync(file, "utf8");
  const rel = posix(path.relative(dist, file));
  for (const m of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
    const link = m[1];
    if (/^(https?:|mailto:|data:)/.test(link)) continue;
    const [p, hash] = link.split("#");
    const target = p ? path.resolve(path.dirname(file), p) : file;
    const resolved = fs.existsSync(target) && fs.statSync(target).isDirectory() ? path.join(target, "index.html") : target;
    if (!fs.existsSync(resolved)) {
      problems.push(`${rel}: link to missing target "${link}"`);
      continue;
    }
    if (hash && resolved.endsWith(".html") && !idsOf(resolved).has(hash)) problems.push(`${rel}: link to missing anchor "${link}"`);
  }
}
const home = fs.readFileSync(path.join(dist, "index.html"), "utf8");
if (!/<h1[^>]*>[^<]*Make any agent work infinitely/i.test(home)) problems.push("the landing page must have the heading \"Make any agent work infinitely\"");
for (const p of pages) if (!p.html.trim()) problems.push(`${p.src} rendered empty`);

for (const w of warnings) console.warn(`warning: ${w}`);
if (problems.length) {
  console.error(`\nSite build failed with ${problems.length} problem${problems.length === 1 ? "" : "s"}:`);
  for (const p of problems) console.error(`  - ${p}`);
  process.exit(1);
}
console.log(`Built ${pages.length} docs pages plus the landing page into ${path.relative(process.cwd(), dist) || "."}${siteUrl ? ` for ${siteUrl}` : ""}.`);

/** web search (DuckDuckGo HTML page) and page reading, with private addresses blocked */
import dns from "node:dns/promises";
import net from "node:net";

const strip = (h) => h.replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();

export function parseDuck(html) {
  const out = [];
  const re = /class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>(?:[\s\S]*?class="result__snippet"[^>]*>([\s\S]*?)<\/a>)?/g;
  for (const m of html.matchAll(re)) {
    const raw = m[1].replace(/&amp;/g, "&");
    const target = new URL(raw, "https://duckduckgo.com");
    out.push({ title: strip(m[2]), url: target.searchParams.get("uddg") || target.href, snippet: strip(m[3] || "") });
    if (out.length === 6) break;
  }
  return out;
}

export async function webSearch({ query }) {
  const res = await fetch("https://html.duckduckgo.com/html/?q=" + encodeURIComponent(query), { headers: { "user-agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(15_000) });
  const results = parseDuck(await res.text());
  if (!results.length) throw new Error(`DuckDuckGo returned no results (HTTP ${res.status}). It may be rate limiting.`);
  return results;
}

const PRIVATE = new net.BlockList();
for (const [ip, bits] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.168.0.0", 16]]) PRIVATE.addSubnet(ip, bits);
for (const [ip, bits] of [["::", 127], ["fc00::", 7], ["fe80::", 10]]) PRIVATE.addSubnet(ip, bits, "ipv6");

export async function assertPublic(url) {
  const u = new URL(url);
  if (!/^https?:$/.test(u.protocol)) throw new Error("Only http and https pages can be read.");
  const host = u.hostname.replace(/^\[|\]$/g, "");
  for (const a of await dns.lookup(host, { all: true })) if (PRIVATE.check(a.address, a.family === 6 ? "ipv6" : "ipv4")) throw new Error("Local and private addresses are blocked.");
  return u;
}

export async function fetchPage({ url }) {
  let u = await assertPublic(url);
  for (let hop = 0; hop < 4; hop++) {
    const res = await fetch(u, { redirect: "manual", signal: AbortSignal.timeout(15_000) });
    const next = res.status >= 300 && res.status < 400 && res.headers.get("location");
    if (!next) return strip((await res.text()).slice(0, 500_000));
    u = await assertPublic(new URL(next, u));
  }
  throw new Error("Too many redirects.");
}

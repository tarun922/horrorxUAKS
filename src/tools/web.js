/** web search (DuckDuckGo HTML page) and page reading, with private addresses blocked */
import dns from "node:dns/promises";
import http from "node:http";
import https from "node:https";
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
for (const [ip, bits] of [["192.0.0.0", 24], ["198.18.0.0", 15], ["224.0.0.0", 4], ["240.0.0.0", 4], ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.168.0.0", 16]]) PRIVATE.addSubnet(ip, bits);
for (const [ip, bits] of [["64:ff9b::", 96], ["2002::", 16], ["::", 127], ["fc00::", 7], ["fe80::", 10]]) PRIVATE.addSubnet(ip, bits, "ipv6");

export async function assertPublic(url) {
  const u = new URL(url);
  if (!/^https?:$/.test(u.protocol)) throw new Error("Only http and https pages can be read.");
  const host = u.hostname.replace(/^\[|\]$/g, "");
  for (const a of await dns.lookup(host, { all: true })) if (PRIVATE.check(a.address, a.family === 6 ? "ipv6" : "ipv4")) throw new Error("Local and private addresses are blocked.");
  return u;
}

const isPrivate = (a) => PRIVATE.check(a.address, a.family === 6 ? "ipv6" : "ipv4");

/** used for the real connection, so a name that changes its answer after the first check is still blocked */
export function guardedLookup(host, opts, cb) {
  dns.lookup(host, { all: true }).then((addrs) => {
    if (addrs.some(isPrivate)) return cb(new Error("Local and private addresses are blocked."));
    return opts?.all ? cb(null, addrs) : cb(null, addrs[0].address, addrs[0].family);
  }, cb);
}

/** reads at most `max` bytes, following a few redirects */
export function fetchText(u, { max = 500_000, guard = true, hop = 0 } = {}) {
  return new Promise((resolve, reject) => {
    const mod = u.protocol === "https:" ? https : http;
    const req = mod.get(u, { headers: { "user-agent": "Mozilla/5.0" }, timeout: 15_000, ...(guard && { lookup: guardedLookup }) }, async (res) => {
      const next = res.statusCode >= 300 && res.statusCode < 400 && res.headers.location;
      if (next) {
        res.resume();
        if (hop >= 3) return reject(new Error("Too many redirects."));
        try {
          const to = guard ? await assertPublic(new URL(next, u)) : new URL(next, u);
          return resolve(fetchText(to, { max, guard, hop: hop + 1 }));
        } catch (e) {
          return reject(e);
        }
      }
      const parts = [];
      let size = 0;
      res.on("data", (c) => {
        parts.push(c);
        if ((size += c.length) >= max) res.destroy(); // enough: do not keep downloading
      });
      res.on("close", () => resolve(strip(Buffer.concat(parts).subarray(0, max).toString("utf8"))));
      res.on("error", () => {});
    });
    req.on("timeout", () => req.destroy(new Error("The page took too long.")));
    req.on("error", reject);
  });
}

export async function fetchPage({ url }) {
  return fetchText(await assertPublic(url));
}

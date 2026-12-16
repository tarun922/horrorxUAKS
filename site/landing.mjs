// The landing page body. Plain functions returning HTML strings; the builder wraps them in the shared header and footer.
const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// one beat of the pulse line is 164 px wide; the page repeats it
const BEAT = "l 40 0 l 6 -6 l 6 6 l 10 0 l 6 4 l 8 -34 l 8 46 l 8 -16 l 12 0 l 14 -8 l 14 8 l 32 0";
const PULSE_D = `M0 40 ${Array(24).fill(BEAT).join(" ")}`;

// The A to Z of features. Every entry is real; slug is the docs page that explains it.
const AZ = [
  ["A", "Admin API", "Everything the web UI does is a JSON API you can script.", "admin-api"],
  ["B", "Backoff", "Cooldowns follow Retry-After headers or grow exponentially, per key and per model.", "how-it-works"],
  ["C", "Client keys", "One key per agent. Limit it, restrict its models, revoke it alone.", "clients"],
  ["D", "Doctor", "One command checks Node, your master key, storage, Firebase and cloudflared.", "cli"],
  ["E", "Encryption", "AES-256-GCM before anything is stored, bound to the provider's address.", "security"],
  ["F", "Fallback routes", "Name a chain of models. When one fails, the next one answers.", "routes"],
  ["G", "Gateway", "One OpenAI-compatible address in front of every key you own.", "http-api"],
  ["H", "Headers that explain", "x-uaks-provider and x-uaks-attempts show who answered and how many tries it took.", "http-api"],
  ["I", "Instances", "Run it on several machines. They share one vault and list each other's addresses.", "firebase"],
  ["J", "JSON errors", "Failures say what was tried and never include a key.", "http-api"],
  ["K", "Key rotation", "Take turns, least recently used, random, or in the order added.", "how-it-works"],
  ["L", "Local models", "Ollama, LM Studio, llama.cpp, vLLM and Jan need no key. Use them as the last resort.", "providers"],
  ["M", "Migrate", "Copy keys you added locally into Firebase, sealed again, then verified.", "firebase"],
  ["N", "Namespaces", "Keep separate vaults inside one Firebase project.", "firebase"],
  ["O", "OpenAI compatible", "Streaming, tools and vision pass through. Anything with a base URL setting works.", "connect-agents"],
  ["P", "Providers", "Built-in presets, grouped, each with the page where you get its key.", "providers"],
  ["Q", "Quiet logs", "Prompts and replies are never stored. The log keeps only metadata, in memory.", "security"],
  ["R", "Routes", "Stable model names for your agents, plus a fallback route for names you did not plan for.", "routes"],
  ["S", "Streaming", "Events pass through, providers that cannot stream are converted, and keep-alive stops tunnels cutting slow requests.", "http-api"],
  ["T", "Tunnel", "A Cloudflare tunnel gives you a public address, quick or on your own domain.", "cloudflare-tunnel"],
  ["U", "UI", "A dashboard to add keys, build routes, create client keys and watch traffic live.", "web-ui"],
  ["V", "Verify", "Read your keys back from Firebase and see that each one is ciphertext.", "firebase"],
  ["W", "Wildcards", "Allow a client only groq/* or one route.", "clients"],
  ["X", "x-api-key", "Send the client key as a Bearer token or as an x-api-key header.", "http-api"],
  ["Y", "Yours", "No hosted service, no account, no telemetry. Your keys, your Firebase, your machines.", "faq"],
  ["Z", "Zero dependencies", "Nothing to install for local use. firebase-admin is optional.", "getting-started"],
];

const WHAT_HAPPENS = [
  ["Groq key 1 answered", "1", "Nothing special. The agent gets its reply."],
  ["Groq key 1 was rate limited, key 2 answered", "2", "Key 1 cools down for that model and is skipped until the timer ends."],
  ["Every Groq key is cooling, Cerebras answered", "1", "Groq is skipped without a single wasted request."],
  ["Every cloud key is limited, local Ollama answered", "1", "A no-key local model as the last target keeps the agent alive."],
];

const SNIPPETS = {
  curl: `curl https://YOUR-ADDRESS/v1/chat/completions \\
  -H "Authorization: Bearer hx-YOUR_CLIENT_KEY" \\
  -H "Content-Type: application/json" \\
  -d '{"model": "auto", "messages": [{"role": "user", "content": "Hello"}]}'`,
  Python: `from openai import OpenAI

client = OpenAI(base_url="https://YOUR-ADDRESS/v1", api_key="hx-YOUR_CLIENT_KEY")
reply = client.chat.completions.create(
    model="auto",
    messages=[{"role": "user", "content": "Hello"}],
)
print(reply.choices[0].message.content)`,
  "Node.js": `import OpenAI from "openai";

const client = new OpenAI({ baseURL: "https://YOUR-ADDRESS/v1", apiKey: "hx-YOUR_CLIENT_KEY" });
const reply = await client.chat.completions.create({
  model: "auto",
  messages: [{ role: "user", content: "Hello" }],
});
console.log(reply.choices[0].message.content);`,
  "Env vars": `# Most agents and SDKs read these
OPENAI_BASE_URL=https://YOUR-ADDRESS/v1
OPENAI_API_KEY=hx-YOUR_CLIENT_KEY
# then use a route name as the model: auto`,
  Buddy: `// Buddy config: providers.proxy
"proxy": { "baseUrl": "https://YOUR-ADDRESS/v1", "protocol": "openai", "model": "auto" }

// Buddy keys
PROXY_KEY = "hx-YOUR_CLIENT_KEY"`,
};

export function landingBody(ctx) {
  const { root, repoUrl, config, presets, groups } = ctx;
  // drop a trailing "(...)" from a name unless that would make two providers look identical
  const plain = (p) => p.name.replace(/ \(.*\)$/, "");
  const short = (p) => (presets.filter((q) => plain(q) === plain(p)).length === 1 ? plain(p) : p.name);
  const docs = (slug) => `${root}docs/${slug}/`;
  const free = presets.filter((p) => p.free).length;
  const checked = presets.filter((p) => p.verified).length;

  const hero = `<section class="hero">
  <div class="pulse-bg" aria-hidden="true"><svg class="pulse-svg" viewBox="0 0 3936 80" width="3936" height="80" focusable="false"><path d="${PULSE_D}" /></svg></div>
  <div class="wrap hero-inner">
    <p class="kicker">An open-source gateway for every AI key you own.</p>
    <h1>${esc(config.heading)}</h1>
    <p class="lead">horrorxUAKS puts one OpenAI-compatible address in front of all your provider keys. When a key hits its limit it moves to the next key, then the next provider, so your agent keeps going.</p>
    <div class="cta">
      <a class="btn primary" href="${docs("getting-started")}">Get started in ten minutes</a>
      <a class="btn" href="${repoUrl}" rel="noopener">View on GitHub</a>
    </div>
    <div class="code hero-code"><div class="code-bar"><span class="code-lang">bash</span><button class="copy" type="button" aria-label="Copy code">Copy</button></div><pre><code>git clone ${esc(repoUrl)}.git &amp;&amp; cd ${esc(repoUrl.split("/").pop())}
node bin/uaks.js init
node bin/uaks.js start</code></pre></div>
    <p class="muted small">Needs Node.js 18.17 or newer. Nothing to install: no runtime dependencies.</p>
  </div>
</section>`;

  const seen = `<section class="wrap section" id="what-your-agent-sees">
  <h2>Your agent sees a normal answer. Every time.</h2>
  <p class="lead">Here is what happens behind one model name, <code>auto</code>, as keys run out. The agent never has to know.</p>
  <div class="table-wrap"><table>
    <caption class="muted">An illustration of how requests are handled, not a measurement.</caption>
    <thead><tr><th>Request for <code>auto</code></th><th class="num">Tries</th><th>What UAKS did</th></tr></thead>
    <tbody>${WHAT_HAPPENS.map(([a, t, b]) => `<tr><td>${esc(a)}</td><td class="num">${t}</td><td>${esc(b)}</td></tr>`).join("")}</tbody>
  </table></div>
  <p>Rate limits, revoked keys, empty credit and provider outages are all handled the same way: skip, rotate, fall back. <a href="${docs("how-it-works")}">See every case</a>.</p>
</section>`;

  const multi = `<section class="wrap section" id="multi">
  <h2>Two or three models on one task</h2>
  <p class="lead">Ask for <code>uaks/multi</code>: models propose in parallel, and one lead writes the answer. Only the lead touches your tools. <code>uaks/auto</code> picks models by the kind of work. <a href="${ctx.root}docs/multi-route/">How it works</a></p>
</section>`;

  const flow = `<section class="wrap section" id="how-it-works">
  <h2>One address in front of everything</h2>
  <figure class="flow">
    <svg viewBox="0 0 960 380" role="img" aria-label="Agents on the left call horrorxUAKS in the middle, which rotates keys across providers on the right. Firebase stores encrypted keys and a Cloudflare tunnel gives a public address." focusable="false">
      <text class="f-label" x="20" y="28">Your agents</text>
      <g class="f-box"><rect x="20" y="50" width="200" height="56" rx="8"/><text x="120" y="84" text-anchor="middle">Buddy</text></g>
      <g class="f-box"><rect x="20" y="140" width="200" height="56" rx="8"/><text x="120" y="174" text-anchor="middle">Cline, aider, scripts</text></g>
      <g class="f-box"><rect x="20" y="230" width="200" height="56" rx="8"/><text x="120" y="264" text-anchor="middle">Any OpenAI SDK</text></g>
      <path class="f-line" d="M220 78 H330 M220 168 H330 M220 258 H330"/>
      <text class="f-small" x="275" y="150" text-anchor="middle">client key</text>
      <g class="f-main"><rect x="330" y="50" width="300" height="236" rx="12"/>
        <text class="f-title" x="480" y="104" text-anchor="middle">horrorxUAKS</text>
        <text x="480" y="140" text-anchor="middle">one address, one key</text>
        <text x="480" y="172" text-anchor="middle">rotation and fallback</text>
        <text x="480" y="204" text-anchor="middle">routes and client keys</text>
        <text x="480" y="236" text-anchor="middle">web dashboard</text></g>
      <path class="f-line" d="M630 78 H740 M630 168 H740 M630 258 H740"/>
      <text class="f-label" x="740" y="28">Your providers and keys</text>
      <g class="f-box"><rect x="740" y="50" width="200" height="56" rx="8"/><text x="756" y="74">Groq</text><g class="f-pill"><rect x="756" y="82" width="52" height="16" rx="8"/><rect x="814" y="82" width="52" height="16" rx="8"/></g></g>
      <g class="f-box"><rect x="740" y="140" width="200" height="56" rx="8"/><text x="756" y="164">Gemini, OpenRouter, xAI</text><g class="f-pill"><rect x="756" y="172" width="52" height="16" rx="8"/><rect x="814" y="172" width="52" height="16" rx="8"/><rect x="872" y="172" width="52" height="16" rx="8"/></g></g>
      <g class="f-box"><rect x="740" y="230" width="200" height="56" rx="8"/><text x="756" y="264">Your Ollama (no key)</text></g>
      <path class="f-dash" d="M400 286 V330 M560 286 V330"/>
      <g class="f-box f-soft"><rect x="300" y="330" width="200" height="40" rx="8"/><text x="400" y="355" text-anchor="middle">Firebase: encrypted keys</text></g>
      <g class="f-box f-soft"><rect x="520" y="330" width="200" height="40" rx="8"/><text x="620" y="355" text-anchor="middle">Cloudflare tunnel</text></g>
    </svg>
    <ol class="flow-steps">
      <li>Your agents call one address with a client key.</li>
      <li>horrorxUAKS picks a provider key, rotates and falls back.</li>
      <li>Your provider keys live encrypted, in a local file or your Firebase project.</li>
      <li>An optional Cloudflare tunnel gives you a public address.</li>
    </ol>
    <figcaption class="muted">Optional parts are dashed. Provider keys never leave the server.</figcaption>
  </figure>
</section>`;

  const shot = ctx.shot
    ? `<section class="wrap section" id="dashboard">
  <h2>A dashboard for all of it</h2>
  <p class="lead">Add keys by pasting a list, build fallback routes, create a client key per agent, and watch traffic on a live pulse line.</p>
  <div class="frame"><img src="${root}${ctx.shot.src}" alt="The horrorxUAKS Overview page showing the unified endpoint, key counts, a live pulse line and recent requests" width="${ctx.shot.w}" height="${ctx.shot.h}" loading="lazy"></div>
  <p><a href="${docs("web-ui")}">Tour of the web UI</a></p>
</section>`
    : "";

  const az = `<section class="wrap section" id="a-to-z">
  <h2>From A to Z</h2>
  <p class="lead">Everything horrorxUAKS does, in alphabetical order. Each entry links to the page that explains it.</p>
  <dl class="az">
${AZ.map(([l, t, d, slug]) => `    <div class="az-item"><dt><span class="az-letter" aria-hidden="true">${l}</span><a href="${docs(slug)}">${esc(t)}</a></dt><dd>${esc(d)}</dd></div>`).join("\n")}
  </dl>
</section>`;

  const providers = `<section class="wrap section" id="providers">
  <h2>${presets.length} providers, plus any OpenAI-compatible URL</h2>
  <p class="lead">${free} have a free tier or free models. ${checked} base URLs were checked against the provider's own docs; the rest say so in the form. Anything not listed works through Custom.</p>
${groups.map((g) => { const list = presets.filter((p) => p.group === g); return list.length ? `  <div class="pgroup"><h3>${esc(g)}</h3><ul>${list.map((p) => `<li>${esc(short(p))}</li>`).join("")}</ul></div>` : ""; }).join("\n")}
  <p><a href="${docs("providers")}">Full list with base URLs and where to get each key</a></p>
</section>`;

  const names = Object.keys(SNIPPETS);
  const connect = `<section class="wrap section" id="connect">
  <h2>Connect any agent</h2>
  <p class="lead">If a tool lets you set an OpenAI base URL and an API key, it works. Use a route name like <code>auto</code> as the model.</p>
  <div class="tabs" role="tablist" aria-label="Examples">${names.map((n, i) => `<button role="tab" id="tab-${i}" aria-controls="panel-${i}" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}" type="button">${esc(n)}</button>`).join("")}</div>
${names.map((n, i) => `  <div class="code tab-panel" role="tabpanel" id="panel-${i}" aria-labelledby="tab-${i}"${i === 0 ? "" : " hidden"}><div class="code-bar"><span class="code-lang">${esc(n)}</span><button class="copy" type="button" aria-label="Copy code">Copy</button></div><pre><code>${esc(SNIPPETS[n])}</code></pre></div>`).join("\n")}
  <p><a href="${docs("connect-agents")}">Settings for Cline, Open WebUI, aider, LangChain and more</a></p>
</section>`;

  const keys = `<section class="wrap section" id="your-keys">
  <h2>Your keys stay yours</h2>
  <div class="trio">
    <div><h3>Firebase sync</h3><p>Use your own Firebase project and every machine you run it on shares one vault. Add a key in the dashboard and it works everywhere. Run <code>uaks verify</code> to read your keys back from Firebase and see for yourself.</p><p><a href="${docs("firebase")}">Set up Firebase</a></p></div>
    <div><h3>Encrypted at rest</h3><p>Provider keys are sealed with AES-256-GCM before they are saved, bound to their provider and address. Firebase holds only ciphertext. Prompts and replies are never stored.</p><p><a href="${docs("security")}">Security model</a></p></div>
    <div><h3>Cloudflare tunnel</h3><p>One command gives you a public address for agents on other machines. Only the API is public; the dashboard stays local.</p><p><a href="${docs("cloudflare-tunnel")}">Set up the tunnel</a></p></div>
  </div>
</section>`;

  const end = `<section class="wrap section end">
  <h2>Ten minutes to an agent that does not stop</h2>
  <div class="cta">
    <a class="btn primary" href="${docs("getting-started")}">Read the getting started guide</a>
    <a class="btn" href="${docs("recipes")}">Copy a recipe</a>
  </div>
</section>`;

  return [hero, seen, multi, flow, shot, az, providers, connect, keys, end].join("\n");
}

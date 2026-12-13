// horrorxUAKS web UI. No framework, no build step; everything is built with h() and plain DOM calls.
const $ = (s, r = document) => r.querySelector(s);
const ui = { S: null, ST: null, skew: 0, open: new Set(), openTries: new Set(), tab: "curl", base: "", token: sessionStorage.getItem("uaks-admin") || "", polling: false };

function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  let value;
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k === "dataset") Object.assign(el.dataset, v);
    else if (k === "value") value = v;
    else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2), v);
    else if (["checked", "selected", "disabled", "hidden"].includes(k)) el[k] = v;
    else el.setAttribute(k, v === true ? "" : String(v));
  }
  for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  if (value !== undefined) el.value = value;
  return el;
}

// ---------- helpers ----------
const nowSrv = () => Date.now() + ui.skew;
const plural = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;
const clock = (t) => new Date(t).toLocaleTimeString([], { hour12: false });
function ago(t) {
  if (!t) return "never";
  const s = Math.max(0, Math.round((nowSrv() - t) / 1000));
  if (s < 5) return "just now";
  if (s < 60) return `${s} s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const hr = Math.round(m / 60);
  return hr < 48 ? `${hr} h ago` : `${Math.round(hr / 24)} d ago`;
}
function countdown(until) {
  const s = Math.max(0, Math.ceil((until - nowSrv()) / 1000));
  return s >= 3600 ? `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m` : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
let toastTimer;
function toast(msg, kind = "") {
  const t = $("#toast");
  t.textContent = msg;
  t.className = "toast show " + kind;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.className = "toast"), kind === "error" ? 6000 : 3200);
}
async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = h("textarea", { "aria-hidden": "true" });
    ta.value = text;
    document.body.append(ta);
    ta.select();
    document.execCommand("copy");
    ta.remove();
  }
  toast("Copied.");
}
const copyBtn = (text, label = "Copy") => h("button", { class: "btn small", type: "button", onclick: () => copyText(typeof text === "function" ? text() : text) }, label);

async function api(method, path, body) {
  const res = await fetch("/admin/api" + path, { method, headers: { authorization: "Bearer " + ui.token, ...(body ? { "content-type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined });
  let data = null;
  try {
    data = await res.json();
  } catch {}
  if (res.status === 401 && data?.error?.code === "bad_admin_token") {
    showLogin("That token is not right.");
    throw new Error("auth");
  }
  if (!res.ok) throw new Error(data?.error?.message || `Request failed (HTTP ${res.status}).`);
  return data;
}
const act = (fn, okMsg) => async (e) => {
  const b = e.currentTarget;
  b.disabled = true;
  try {
    const r = await fn();
    if (okMsg) toast(typeof okMsg === "function" ? okMsg(r) : okMsg);
    await refresh();
  } catch (ex) {
    if (ex.message !== "auth") toast(ex.message, "error");
    b.disabled = false;
  }
};

// ---------- dialogs ----------
function modal({ title, body = [], submit = "Save", cancel = "Cancel", danger = false, keepOpen = false, wide = false, onSubmit }) {
  return new Promise((resolve) => {
    const err = h("p", { class: "form-error", role: "alert" });
    const sbtn = submit ? h("button", { type: "submit", class: "btn " + (danger ? "danger" : "primary") }, submit) : null;
    const dlg = h("dialog", { class: "modal" + (wide ? " wide" : "") });
    const form = h("form", { method: "dialog", class: "modal-form" }, h("h2", {}, title), ...body, err, h("div", { class: "actions" }, cancel ? h("button", { type: "button", class: "btn ghost", onclick: () => dlg.close() }, cancel) : null, sbtn));
    dlg.append(form);
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!onSubmit) return dlg.close();
      sbtn.disabled = true;
      err.textContent = "";
      try {
        const r = await onSubmit(form);
        if (!keepOpen) dlg.close();
        resolve(r ?? true);
      } catch (ex) {
        err.textContent = ex.message === "auth" ? "" : ex.message;
      }
      sbtn.disabled = false;
    });
    dlg.addEventListener("close", () => {
      dlg.remove();
      resolve(false);
    });
    document.body.append(dlg);
    dlg.showModal();
  });
}
const field = (label, input, hint) => h("label", { class: "field" }, h("span", {}, label), input, hint ? h("small", {}, hint) : null);
const confirmModal = (title, text, label) => modal({ title, body: [h("p", { class: "muted" }, text)], submit: label, danger: true, onSubmit: () => true });

// ---------- shell ----------
function showLogin(msg = "") {
  $("#shell").hidden = true;
  $("#login").hidden = false;
  $("#login-error").textContent = msg;
  sessionStorage.removeItem("uaks-admin");
  ui.token = "";
  $("#login-token").focus();
}
function showShell() {
  $("#login").hidden = true;
  $("#shell").hidden = false;
}
async function refresh() {
  ui.S = await api("GET", "/state");
  ui.skew = ui.S.now - Date.now();
  render();
}
function head(title, lead, ...actions) {
  return h("div", { class: "head" }, h("div", {}, h("h1", {}, title), lead ? h("p", { class: "lead" }, lead) : null), h("div", { class: "head-actions" }, actions));
}
const emptyBox = (text, label, onclick) => h("div", { class: "empty" }, h("p", {}, text), h("button", { class: "btn primary", onclick }, label));

function keyChip(k) {
  if (k.state === "disabled") return h("span", { class: "chip off" }, "Disabled");
  if (k.state === "cooling") return h("span", { class: "chip cool" }, "Cooling down ", h("span", { class: "cd", dataset: { until: k.coolingUntil } }, countdown(k.coolingUntil)));
  return h("span", { class: "chip ok" }, "Active");
}
function statusChip(s) {
  if (s >= 200 && s < 400) return h("span", { class: "chip ok" }, String(s));
  if (s === 499) return h("span", { class: "chip plain" }, "Cancelled");
  return h("span", { class: "chip off" }, String(s));
}

// ---------- pulse ----------
function drawPulse() {
  const ser = ui.ST?.series || [];
  const W = 540, base = 34, step = W / 90;
  const pts = [];
  let errPath = "";
  ser.forEach((b, i) => {
    const x = i * step;
    let seg;
    if (b.n > 0) {
      const hg = Math.min(26, 9 + 5 * Math.log2(b.n + 1));
      seg = [[x, base], [x + step * 0.2, base - 3], [x + step * 0.35, base + 4], [x + step * 0.5, base - hg], [x + step * 0.65, base + hg * 0.45], [x + step * 0.8, base]];
      if (b.err) errPath += "M" + seg.slice(1, 5).map((p) => p.map((n) => n.toFixed(1)).join(",")).join(" L");
    } else if (i % 14 === 6) seg = [[x, base], [x + step * 0.4, base - 2.5], [x + step * 0.7, base]];
    else seg = [[x, base]];
    pts.push(...seg);
  });
  pts.push([W, base]);
  $("#pulse-line").setAttribute("points", pts.map((p) => p[0].toFixed(1) + "," + p[1].toFixed(1)).join(" "));
  $("#pulse-err").setAttribute("d", errPath);
  const n = ui.ST?.lastMinute ?? 0;
  $("#pulse-text").textContent = n ? `${plural(n, "request")} in the last minute` : "Quiet for the last minute";
}
async function pollStats() {
  if (document.hidden || !ui.S) return;
  try {
    ui.ST = await api("GET", "/stats?limit=40");
  } catch {
    return;
  }
  drawPulse();
  const rec = $("#recent");
  if (rec) rec.replaceChildren(recentTable());
}

// ---------- overview ----------
function endpoints() {
  const list = [];
  if (ui.S.tunnel?.url) list.push({ label: "Public", url: ui.S.tunnel.url });
  list.push({ label: "Local", url: location.origin });
  return list;
}
const KIND = { ok: "answered", content: "refused the text", ratelimit: "rate limited", auth: "key rejected", quota: "out of credit", forbidden: "no access to the model", server: "server error", network: "no response", client: "bad request", local: "key could not be decrypted" };
function triesBlock(r) {
  if (!r.detail?.length) return null;
  const k = `${r.t}|${r.route}`;
  const d = h("details", { class: "tries", open: ui.openTries.has(k), ontoggle: () => (d.open ? ui.openTries.add(k) : ui.openTries.delete(k)) },
    h("summary", {}, r.detail.length === 1 ? "Show the attempt" : `Show all ${r.detail.length} attempts`),
    h("ul", {}, r.detail.map((a) => h("li", {},
      h("span", { class: "mono" }, `${a.provider}/${a.model}`), a.key ? ` (${a.key})` : "", ": ",
      a.skipped ? `skipped, ${a.skipped}` : `${KIND[a.kind] || a.kind}${a.status ? `, HTTP ${a.status}` : ""}${a.ms != null ? `, ${a.ms} ms` : ""}`,
      a.message ? h("span", { class: "sub bad" }, a.message) : null))));
  return d;
}
function recentTable() {
  const rows = ui.ST?.recent || [];
  if (!rows.length) return h("p", { class: "muted" }, "No requests yet. Send one from an agent, or try a route on the Routes page.");
  return h("div", { class: "scroll" }, h("table", { class: "ledger", "aria-label": "Recent requests" },
    h("thead", {}, h("tr", {}, ["Time", "Client", "Asked for", "Answered by", "Status", "Took", "Tries"].map((t, i) => h("th", { class: i > 4 ? "num" : "" }, t)))),
    h("tbody", {}, rows.map((r) => h("tr", {},
      h("td", { class: "mono" }, clock(r.t)),
      h("td", {}, r.client || "-"),
      h("td", { class: "mono" }, r.route, r.error ? h("span", { class: "sub bad" }, r.error) : null, triesBlock(r)),
      h("td", { class: "mono" }, r.provider ? `${r.provider}/${r.model}` : "-", r.tokens ? h("span", { class: "sub" }, `${r.tokens} tokens`) : null),
      h("td", {}, statusChip(r.status)),
      h("td", { class: "num" }, `${r.ms} ms`),
      h("td", { class: "num" }, String(r.attempts || 1)))))));
}
function viewOverview() {
  const S = ui.S;
  const keys = S.providers.flatMap((p) => p.keys);
  const n = (st) => keys.filter((k) => k.state === st).length;
  const t = S.tunnel;
  const box = h("div", {}, ...endpoints().map((e) => h("div", { class: "endpoint" }, h("span", { class: "label" }, e.label), h("code", {}, e.url + "/v1"), copyBtn(e.url + "/v1"))));
  let tunnelNote = null;
  if (t.state === "starting" || t.state === "restarting") tunnelNote = "The tunnel is starting. The public address appears here in a few seconds.";
  else if (t.state === "error") tunnelNote = "The tunnel could not start: " + (t.error || "unknown error") + ".";
  else if (!t.url) tunnelNote = "There is no public tunnel. Start UAKS with  node bin/uaks.js start --tunnel  to get one.";
  const summary = !S.providers.length
    ? "Add a provider and its keys to start routing requests."
    : keys.length
      ? [h("b", {}, plural(n("active"), "key")), " ready, ", h("b", {}, String(n("cooling"))), " cooling down, ", h("b", {}, String(n("disabled"))), " disabled, across ", plural(S.providers.length, "provider"), "."]
      : "Your providers have no keys yet. Open Providers to add some.";
  return h("div", {},
    head("Unified endpoint", "Point any OpenAI-compatible agent at this address. Your provider keys stay on the server."),
    box,
    tunnelNote ? h("p", { class: "muted" }, tunnelNote) : null,
    h("p", { class: "summary" }, summary),
    S.providers.length && S.store.kind !== "firestore" ? h("p", { class: "muted" }, "Your keys are stored only on this computer, not in Firebase. Open Settings to see how to sync them.") : null,
    S.localVault?.found && (S.localVault.error || S.localVault.missing?.total)
      ? h("p", { class: "notice-line" }, S.localVault.error ? "Keys from before Firebase were found on this computer but could not be unlocked. " : `${plural(S.localVault.missing.keys, "key")} from before Firebase ${S.localVault.missing.keys === 1 ? "is" : "are"} on this computer and not in Firebase yet. `, h("a", { href: "#/settings" }, "Open Settings"))
      : null,
    !S.providers.length ? emptyBox("Nothing is connected yet. Each provider you add can hold as many keys as you have.", "Add your first provider", () => { location.hash = "#/providers"; addProviderDialog(); }) : null,
    h("h2", { class: "section-title" }, "Recent requests"),
    h("div", { id: "recent" }, recentTable()));
}

// ---------- providers ----------
function providerDrawer(p) {
  const open = ui.open.has(p.id);
  const active = p.keys.filter((k) => k.state === "active").length;
  const toggle = () => { open ? ui.open.delete(p.id) : ui.open.add(p.id); render(); };
  const head_ = h("button", { class: "drawer-head", "aria-expanded": String(open), onclick: toggle },
    h("span", { class: "caret", "aria-hidden": "true" }, "\u25B8"),
    h("span", { class: "d-name" }, p.name),
    h("span", { class: "d-url mono" }, p.baseUrl),
    h("span", { class: "muted" }, p.authStyle === "none" ? "No key needed" : `${active} of ${plural(p.keys.length, "key")} active`),
    p.enabled === false ? h("span", { class: "chip off" }, "Off") : h("span", {}));
  const el = h("section", { class: "drawer" }, head_);
  if (!open) return el;
  const tools = h("div", { class: "drawer-tools" },
    p.authStyle !== "none" ? h("button", { class: "btn small", onclick: () => addKeysDialog(p) }, "Add keys") : null,
    h("button", { class: "btn small", onclick: act(() => api("POST", `/providers/${p.id}/models/refresh`), (r) => `Found ${plural(r.count, "model")}.`) }, "Refresh models"),
    h("span", { class: "info" }, p.fetchedModels.length ? `${plural(p.fetchedModels.length, "model")} known` : "Models not fetched yet"),
    h("span", { class: "spacer" }),
    h("button", { class: "btn small", onclick: () => editProviderDialog(p) }, "Edit"),
    h("button", { class: "btn small", onclick: act(() => api("PATCH", `/providers/${p.id}`, { enabled: p.enabled === false }), p.enabled === false ? "Provider turned on." : "Provider turned off.") }, p.enabled === false ? "Turn on" : "Turn off"),
    h("button", { class: "btn small danger", onclick: async () => { if (await confirmModal(`Remove ${p.name}?`, `This deletes the provider and its ${plural(p.keys.length, "key")}. Routes that point to it will stop working.`, "Remove provider")) { await api("DELETE", `/providers/${p.id}`).catch((e) => toast(e.message, "error")); ui.open.delete(p.id); refresh(); } } }, "Remove"));
  const table = p.keys.length
    ? h("div", { class: "scroll" }, h("table", { class: "ledger", "aria-label": `Keys for ${p.name}` },
        h("thead", {}, h("tr", {}, ["Label", "Key", "State", "Usage", "Last used", ""].map((t) => h("th", {}, t)))),
        h("tbody", {}, p.keys.map((k) => h("tr", {},
          h("td", { class: "nw" }, k.label),
          h("td", { class: "mono nw" }, "\u2022\u2022\u2022\u2022" + k.last4),
          h("td", {}, keyChip(k), k.state === "disabled" && k.disabledReason ? h("span", { class: "sub bad" }, k.disabledReason) : null, k.lastError && k.state !== "disabled" ? h("span", { class: "sub bad" }, `Last error: ${k.lastError}`) : null),
          h("td", {}, k.uses ? `${plural(k.uses, "use")}, ${plural(k.errors, "error")}` : "Not used yet"),
          h("td", {}, ago(k.lastUsedAt)),
          h("td", { class: "acts" },
            h("button", { class: "btn small", onclick: act(() => api("POST", `/keys/${k.id}/test`), (r) => r.message) }, "Test"),
            h("button", { class: "btn small", onclick: act(() => api("PATCH", `/keys/${k.id}`, { enabled: !k.enabled }), k.enabled ? "Key turned off." : "Key turned on.") }, k.enabled ? "Turn off" : "Turn on"),
            h("button", { class: "btn small danger", onclick: async () => { if (await confirmModal("Remove this key?", `${k.label} (ending ${k.last4}) will be deleted from every machine that syncs with this vault.`, "Remove key")) { await api("DELETE", `/keys/${k.id}`).catch((e) => toast(e.message, "error")); refresh(); } } }, "Remove")))))))
    : p.authStyle === "none" ? null : h("p", { class: "muted" }, "No keys yet. Add one and requests can start flowing.");
  el.append(h("div", { class: "drawer-body" }, tools, table));
  return el;
}
function viewProviders() {
  const S = ui.S;
  return h("div", {},
    head("Providers", "A provider holds one or more keys. When a key hits its limit, UAKS switches to the next key, then to the next target in the route.", h("button", { class: "btn primary", onclick: addProviderDialog }, "Add provider")),
    S.providers.length ? h("div", {}, S.providers.map(providerDrawer)) : emptyBox("No providers yet. Pick a service, paste its keys, and you are set.", "Add provider", addProviderDialog));
}
function addProviderDialog() {
  const S = ui.S;
  const preset = h("select", {}, S.presetGroups.map((g) => h("optgroup", { label: g }, S.presets.filter((p) => p.group === g).map((p) => h("option", { value: p.id }, p.name + (p.free ? "  (free tier)" : ""))))));
  const info = h("div", { class: "preset-info" });
  const needs = h("small", { class: "needs" });
  const name = h("input", { type: "text", maxlength: "60", placeholder: "Display name" });
  const url = h("input", { type: "url", required: true, placeholder: "https://api.example.com/v1" });
  const auth = h("select", {}, h("option", { value: "bearer" }, "Bearer key (most providers)"), h("option", { value: "x-api-key" }, "x-api-key header"), h("option", { value: "none" }, "No key (local model)"));
  const keys = h("textarea", { placeholder: "One key per line", spellcheck: "false", autocomplete: "off" });
  const link = h("small", {});
  const keysField = field("API keys", keys, "Keys are encrypted before they are stored. Paste as many as you have.");
  const sync = () => {
    const p = S.presets.find((x) => x.id === preset.value);
    name.value = p.id === "custom" ? "" : p.name;
    url.value = p.baseUrl;
    auth.value = p.authStyle || "bearer";
    link.replaceChildren(p.keyUrl ? h("a", { href: p.keyUrl, target: "_blank", rel: "noopener noreferrer" }, "Where do I get a key?") : "");
    info.replaceChildren(...[
      p.note ? h("p", {}, p.note) : null,
      p.free ? h("p", {}, "Has a free tier or free models. Limits change, so check the provider's page.") : null,
      p.id === "custom" ? null : h("p", {}, p.verified ? `Base URL checked against the provider's docs on ${S.presetsCheckedOn}.` : "Base URL is from memory of the provider's docs. If requests return 404, compare it with their docs and edit it."),
    ].filter(Boolean));
    needs.textContent = p.needs || "";
    keysField.hidden = auth.value === "none";
  };
  preset.addEventListener("change", sync);
  auth.addEventListener("change", () => (keysField.hidden = auth.value === "none"));
  sync();
  return modal({
    title: "Add a provider",
    submit: "Add provider",
    body: [field("Service", preset), info, link, field("Name", name), field("Base URL", url, "Requests go to this address plus /chat/completions."), needs, keysField, h("details", { class: "more" }, h("summary", {}, "More options"), field("Authentication", auth))],
    onSubmit: async () => {
      const r = await api("POST", "/providers", { preset: preset.value, name: name.value, baseUrl: url.value, authStyle: auth.value, keys: keys.value });
      ui.open.add(r.provider.id);
      toast(`Added ${r.provider.name}${r.keys ? ` with ${plural(r.keys.added, "key")}` : ""}${S.store.kind === "firestore" ? ", saved to Firebase" : ""}.`);
      await refresh();
    },
  });
}
function addKeysDialog(p) {
  const keys = h("textarea", { placeholder: "One key per line", spellcheck: "false", autocomplete: "off", required: true });
  const label = h("input", { type: "text", maxlength: "60", placeholder: `Optional, for example "second account"` });
  return modal({
    title: `Add keys to ${p.name}`,
    submit: "Add keys",
    body: [field("API keys", keys, "Duplicates are skipped. Keys are encrypted before they are stored."), field("Label", label)],
    onSubmit: async () => {
      const r = await api("POST", `/providers/${p.id}/keys`, { keys: keys.value, label: label.value });
      toast(`Added ${plural(r.added, "key")}${ui.S.store.kind === "firestore" && r.added ? ` and saved ${r.added === 1 ? "it" : "them"} to Firebase` : ""}${r.duplicates ? `, skipped ${plural(r.duplicates, "duplicate")}` : ""}${r.invalid ? `, ${plural(r.invalid, "entry", "entries")} did not look like keys` : ""}.`);
      await refresh();
    },
  });
}
function editProviderDialog(p) {
  const name = h("input", { type: "text", value: p.name, maxlength: "60" });
  const url = h("input", { type: "url", value: p.baseUrl, required: true });
  const auth = h("select", { value: p.authStyle }, h("option", { value: "bearer" }, "Bearer key"), h("option", { value: "x-api-key" }, "x-api-key header"), h("option", { value: "none" }, "No key"));
  const headers = h("textarea", { spellcheck: "false" });
  headers.value = Object.keys(p.headers || {}).length ? JSON.stringify(p.headers, null, 2) : "";
  const models = h("textarea", { spellcheck: "false", placeholder: "Optional. One model id per line, for providers that cannot list their models." });
  models.value = (p.models || []).join("\n");
  const drop = h("input", { type: "text", value: (p.dropParams || []).join(", "), placeholder: "For example: store, reasoning_effort" });
  return modal({
    title: `Edit ${p.name}`,
    body: [field("Name", name), field("Base URL", url), field("Authentication", auth), field("Extra headers", headers, "JSON, like {\"X-Title\": \"my app\"}. Sent with every request."), field("Models", models), field("Remove these request fields", drop, "Comma separated. Use it when a provider rejects a field agents send.")],
    onSubmit: async () => {
      let hdrs = {};
      if (headers.value.trim()) {
        try { hdrs = JSON.parse(headers.value); } catch { throw new Error('Extra headers must be valid JSON, like {"X-Title": "my app"}.'); }
      }
      await api("PATCH", `/providers/${p.id}`, { name: name.value, baseUrl: url.value, authStyle: auth.value, headers: hdrs, models: models.value.split("\n"), dropParams: drop.value.split(",") });
      toast("Provider saved.");
      await refresh();
    },
  });
}

// ---------- routes ----------
function viewRoutes() {
  const S = ui.S;
  return h("div", {},
    head("Routes", "A route is a model name your agents can use, like auto. It tries its targets in order and moves on when one fails.", h("button", { class: "btn primary", onclick: () => routeDialog(null), disabled: !S.providers.length }, "Create route")),
    S.aliases.length
      ? h("div", {}, S.aliases.map((a) => h("section", { class: "route" },
          h("div", {}, h("h3", {}, a.id), h("p", { class: "muted" }, a.strategy === "balance" ? "Spreads requests across targets" : "Tries targets in order"), a.enabled === false ? h("p", { class: "chip off" }, "Off") : null),
          h("ol", {}, a.targets.map((t) => h("li", {}, h("code", {}, t.provider), " ", h("span", {}, "\u2192"), " ", h("code", {}, t.model)))),
          h("div", { class: "acts" },
            h("button", { class: "btn small", onclick: () => tryDialog(a.id) }, "Try"),
            h("button", { class: "btn small", onclick: () => routeDialog(a) }, "Edit"),
            h("button", { class: "btn small danger", onclick: async () => { if (await confirmModal(`Remove route ${a.id}?`, "Agents that use this name will get a model-not-found error.", "Remove route")) { await api("DELETE", `/aliases/${encodeURIComponent(a.id)}`).catch((e) => toast(e.message, "error")); refresh(); } } }, "Remove")))))
      : emptyBox(S.providers.length ? "Routes give every agent one stable model name that falls back across providers. Try creating one called auto." : "Add a provider first. Routes point at provider models.", S.providers.length ? "Create route" : "Go to providers", () => (S.providers.length ? routeDialog(null) : (location.hash = "#/providers"))));
}
function routeDialog(existing) {
  const S = ui.S;
  const name = h("input", { type: "text", value: existing?.id || "", placeholder: "auto", maxlength: "64", required: true, disabled: !!existing, pattern: "[A-Za-z0-9][A-Za-z0-9._:\\-]*" });
  const strat = h("select", { value: existing?.strategy || "fallback" }, h("option", { value: "fallback" }, "Try targets in order"), h("option", { value: "balance" }, "Spread requests across targets"));
  let targets = existing ? existing.targets.map((t) => ({ ...t })) : [{ provider: S.providers[0].id, model: "" }];
  const list = h("div", { class: "targets" });
  const exampleFor = (pid) => {
    const p = S.providers.find((x) => x.id === pid);
    return (p?.models?.[0]) || S.presets.find((x) => x.id === p?.preset)?.example || "model name";
  };
  const draw = () => {
    list.replaceChildren(...targets.map((t, i) => {
      const prov = h("select", { value: t.provider, "aria-label": `Target ${i + 1} provider` }, S.providers.map((p) => h("option", { value: p.id }, p.name)));
      const dl = h("datalist", { id: `dl-${i}` });
      const fill = () => { const p = S.providers.find((x) => x.id === prov.value); dl.replaceChildren(...[...new Set([...(p?.models || []), ...(p?.fetchedModels || [])])].slice(0, 300).map((m) => h("option", { value: m }))); };
      fill();
      const model = h("input", { type: "text", value: t.model, list: `dl-${i}`, placeholder: exampleFor(t.provider), "aria-label": `Target ${i + 1} model`, required: true, spellcheck: "false" });
      prov.addEventListener("change", () => { t.provider = prov.value; model.placeholder = exampleFor(t.provider); fill(); });
      model.addEventListener("input", () => (t.model = model.value));
      return h("div", { class: "target" }, h("span", { class: "n" }, String(i + 1)), prov, model,
        h("span", {},
          h("button", { type: "button", class: "btn small ghost", disabled: i === 0, "aria-label": "Move up", onclick: () => { [targets[i - 1], targets[i]] = [targets[i], targets[i - 1]]; draw(); } }, "Up"),
          h("button", { type: "button", class: "btn small ghost", disabled: i === targets.length - 1, "aria-label": "Move down", onclick: () => { [targets[i + 1], targets[i]] = [targets[i], targets[i + 1]]; draw(); } }, "Down"),
          h("button", { type: "button", class: "btn small ghost", disabled: targets.length === 1, "aria-label": "Remove target", onclick: () => { targets.splice(i, 1); draw(); } }, "Remove")),
        dl);
    }));
  };
  draw();
  return modal({
    title: existing ? `Edit route ${existing.id}` : "Create a route",
    submit: "Save route",
    body: [field("Name", name, "Agents send this as the model name."), field("Strategy", strat), h("div", { class: "field" }, h("span", {}, "Targets"), list), h("button", { type: "button", class: "btn small", onclick: () => { targets.push({ provider: S.providers[0].id, model: "" }); draw(); } }, "Add target")],
    onSubmit: async () => {
      await api("PUT", `/aliases/${encodeURIComponent(name.value.trim())}`, { targets, strategy: strat.value });
      toast("Route saved.");
      await refresh();
    },
  });
}
function tryDialog(model) {
  const prompt = h("input", { type: "text", value: "Reply with the word ready." });
  const out = h("div", { class: "stack" });
  return modal({
    title: `Try ${model}`,
    submit: "Send",
    cancel: "Close",
    keepOpen: true,
    body: [field("Message", prompt), out],
    onSubmit: async () => {
      out.replaceChildren(h("p", { class: "muted" }, "Sending..."));
      const r = await api("POST", "/try", { model, prompt: prompt.value });
      const attempts = h("div", { class: "attempts" }, (r.attempts || []).map((a) => h("span", {}, a.skipped ? `${a.provider}: skipped, ${a.skipped}` : `${a.provider}/${a.model}${a.key ? ` (${a.key})` : ""}: ${a.status || "no response"}${a.message ? `, ${a.message}` : ""}`)));
      out.replaceChildren(r.ok
        ? h("div", { class: "stack" }, h("p", {}, r.text || "(empty reply)"), h("p", { class: "chip ok" }, `Answered by ${r.provider}/${r.model} in ${r.ms} ms after ${plural(r.attempts.length, "try", "tries")}`), attempts)
        : h("div", { class: "stack" }, h("p", { class: "form-error" }, r.error), attempts));
      refresh().catch(() => {});
    },
  });
}

// ---------- clients ----------
function viewClients() {
  const S = ui.S;
  return h("div", {},
    head("Clients", "Clients are the keys your agents use to call UAKS. Provider keys never leave this server, so you can hand a client key to any agent and revoke it later.", h("button", { class: "btn primary", onclick: clientDialog }, "New client key")),
    S.clients.length
      ? h("div", { class: "scroll" }, h("table", { class: "ledger", "aria-label": "Client keys" },
          h("thead", {}, h("tr", {}, ["Name", "Key", "Limit", "Models", "Last used", "Status", ""].map((t) => h("th", {}, t)))),
          h("tbody", {}, S.clients.map((c) => h("tr", {},
            h("td", {}, c.label),
            h("td", { class: "mono" }, c.prefix + "\u2026"),
            h("td", {}, c.rpm ? `${c.rpm} per minute` : "No limit"),
            h("td", { class: "mono" }, c.models.length ? c.models.join(", ") : "All"),
            h("td", {}, c.uses ? `${ago(c.lastUsedAt)}, ${plural(c.uses, "request")}` : "Not used yet"),
            h("td", {}, c.enabled ? h("span", { class: "chip ok" }, "Active") : h("span", { class: "chip off" }, "Off")),
            h("td", { class: "acts" },
              h("button", { class: "btn small", onclick: act(() => api("PATCH", `/clients/${c.id}`, { enabled: !c.enabled }), c.enabled ? "Client turned off." : "Client turned on.") }, c.enabled ? "Turn off" : "Turn on"),
              h("button", { class: "btn small danger", onclick: async () => { if (await confirmModal(`Remove ${c.label}?`, "Agents using this key will stop working right away.", "Remove client")) { await api("DELETE", `/clients/${c.id}`).catch((e) => toast(e.message, "error")); refresh(); } } }, "Remove")))))))
      : emptyBox("No client keys yet.", "New client key", clientDialog));
}
async function clientDialog() {
  const label = h("input", { type: "text", placeholder: "For example: Buddy on my laptop", maxlength: "60", required: true });
  const rpm = h("input", { type: "number", min: "0", max: "100000", placeholder: "No limit" });
  const models = h("textarea", { placeholder: "Optional. One per line. Use * as a wildcard, like groq/*" });
  const r = await modal({
    title: "New client key",
    submit: "Create key",
    body: [field("Name", label, "Helps you recognise it in the request log."), field("Requests per minute", rpm), field("Allowed models or routes", models, "Leave empty to allow everything.")],
    onSubmit: async () => {
      const out = await api("POST", "/clients", { label: label.value, rpm: rpm.value, models: models.value.split("\n") });
      await refresh();
      return out;
    },
  });
  if (r?.key) {
    ui.lastKey = r.key;
    await modal({ title: "Copy your client key", cancel: "Done", submit: "Copy key", keepOpen: true,
      body: [h("p", { class: "muted" }, "This is the only time the full key is shown. Store it in your agent's settings now."), h("div", { class: "keybox" }, r.key)],
      onSubmit: async () => copyText(r.key) });
  }
}

// ---------- connect ----------
function snippets(base, model) {
  const key = "YOUR_CLIENT_KEY";
  return {
    curl: `curl ${base}/v1/chat/completions \\\n  -H "Authorization: Bearer ${key}" \\\n  -H "Content-Type: application/json" \\\n  -d '{"model": "${model}", "messages": [{"role": "user", "content": "Hello"}]}'`,
    Python: `from openai import OpenAI\n\nclient = OpenAI(base_url="${base}/v1", api_key="${key}")\nreply = client.chat.completions.create(\n    model="${model}",\n    messages=[{"role": "user", "content": "Hello"}],\n)\nprint(reply.choices[0].message.content)`,
    "Node.js": `import OpenAI from "openai";\n\nconst client = new OpenAI({ baseURL: "${base}/v1", apiKey: "${key}" });\nconst reply = await client.chat.completions.create({\n  model: "${model}",\n  messages: [{ role: "user", content: "Hello" }],\n});\nconsole.log(reply.choices[0].message.content);`,
    "Env vars": `# Most agents and SDKs read these\nOPENAI_BASE_URL=${base}/v1\nOPENAI_API_KEY=${key}\n# then use this model name: ${model}`,
    Buddy: `// Buddy config: providers.proxy\n"proxy": { "baseUrl": "${base}/v1", "protocol": "openai", "model": "${model}" }\n\n// Buddy keys (wherever it keeps PROXY_KEY, for example keys.js)\nPROXY_KEY = "${key}"`,
  };
}
function viewConnect() {
  const S = ui.S;
  const eps = endpoints();
  if (!ui.base || !eps.some((e) => e.url === ui.base)) ui.base = eps[0].url;
  const first = S.aliases[0]?.id || (() => { const p = S.providers[0]; return p ? `${p.id}/${p.models?.[0] || S.presets.find((x) => x.id === p.preset)?.example || "model-name"}` : "auto"; })();
  const sn = snippets(ui.base, first);
  if (!sn[ui.tab]) ui.tab = "curl";
  const code = h("pre", {}, h("code", {}, sn[ui.tab]));
  return h("div", { class: "stack" },
    head("Connect an agent", "UAKS speaks the OpenAI API, so anything that lets you set a base URL and an API key can use it."),
    h("div", { class: "panel" },
      h("h3", {}, "Address"),
      eps.length > 1 ? h("div", { class: "stack" }, eps.map((e) => h("label", { class: "check" }, h("input", { type: "radio", name: "base", checked: e.url === ui.base, onchange: () => { ui.base = e.url; render(); } }), `${e.label}: `, h("code", {}, e.url)))) : null,
      h("div", { class: "endpoint" }, h("span", { class: "label" }, "Base URL"), h("code", {}, ui.base + "/v1"), copyBtn(ui.base + "/v1")),
      h("p", { class: "muted" }, "For the API key, use a client key from the Clients page. Use a route name as the model, or write provider/model, or a comma separated list to chain models on the fly.")),
    h("div", {}, h("div", { class: "tabs", role: "tablist" }, Object.keys(sn).map((t) => h("button", { role: "tab", "aria-selected": String(t === ui.tab), onclick: () => { ui.tab = t; render(); } }, t))),
      h("div", { class: "code" }, code, copyBtn(sn[ui.tab]))));
}

// ---------- settings ----------
function viewSettings() {
  const S = ui.S;
  const st = S.settings;
  const strategy = h("select", { value: st.keyStrategy }, [["round-robin", "Take turns"], ["least-used", "Least recently used first"], ["random", "Random"], ["priority", "In the order added"]].map(([v, t]) => h("option", { value: v }, t)));
  const attempts = h("input", { type: "number", min: "1", max: "10", value: st.maxKeyAttempts });
  const first = h("input", { type: "number", min: "1", max: "600", value: Math.round(st.firstByteTimeoutMs / 1000) });
  const total = h("input", { type: "number", min: "5", max: "1800", value: Math.round(st.totalTimeoutMs / 1000) });
  const keep = h("input", { type: "number", min: "0", max: "120", value: st.streamKeepAliveSeconds ?? 15 });
  const fb = h("select", { value: st.fallbackAlias || "" }, h("option", { value: "" }, "None, return an error"), S.aliases.map((a) => h("option", { value: a.id }, a.id)));
  const cors = h("input", { type: "text", value: st.cors, placeholder: "*" });
  const fire = S.store.kind === "firestore";
  const sync = h("dl", { class: "kv" },
    h("dt", {}, "Storage"), h("dd", {}, fire ? `Firebase (project ${S.store.projectId || "unknown"}, namespace ${S.store.namespace})` : "This computer only, in an encrypted local file"),
    h("dt", {}, "Status"), h("dd", {}, S.store.state === "error" ? h("span", { class: "chip off" }, S.store.error || "Error") : h("span", { class: "chip ok" }, S.store.state === "ready" ? `Ready, last sync ${ago(S.store.lastSyncAt)}` : S.store.state)),
    h("dt", {}, "Encryption"), h("dd", {}, "Provider keys are sealed with your master key before they are written. Firebase only ever holds ciphertext."),
    h("dt", {}, "This gateway"), h("dd", {}, `${S.instance}, version ${S.version}`));
  const others = S.instances.length ? h("div", { class: "panel" }, h("h3", {}, "Gateways sharing this vault"), h("dl", { class: "kv" }, S.instances.flatMap((i) => [h("dt", {}, i.instance), h("dd", {}, i.url ? h("code", {}, i.url) : "No public URL", ` (${ago(i.at)})`)]))) : null;
  return h("div", { class: "stack" },
    head("Settings"),
    localVaultNotice(),
    h("div", { class: "cols" },
      h("form", { class: "panel", onsubmit: async (e) => {
          e.preventDefault();
          try {
            await api("PUT", "/settings", { keyStrategy: strategy.value, maxKeyAttempts: attempts.value, firstByteTimeoutMs: Number(first.value) * 1000, totalTimeoutMs: Number(total.value) * 1000, streamKeepAliveSeconds: keep.value, fallbackAlias: fb.value, cors: cors.value });
            toast("Settings saved.");
            await refresh();
          } catch (ex) { toast(ex.message, "error"); }
        } },
        h("h3", {}, "Routing"),
        field("How to pick a key", strategy),
        field("Keys to try per provider", attempts, "After this many failures UAKS moves to the next target."),
        field("Wait for the first response (seconds)", first),
        field("Wait for a full reply (seconds)", total),
        field("Keep streams alive while waiting (seconds)", keep, "If a provider is slow, a streaming request sends a small comment this often so tunnels and proxies do not cut the connection. 0 turns it off."),
        field("Route for unknown model names", fb, "Agents often hard-code names like gpt-4o. Pick a route to answer for them."),
        field("Browser origins allowed to call the API", cors, "Use * for any, or a comma separated list of origins."),
        h("div", {}, h("button", { class: "btn primary", type: "submit" }, "Save settings"))),
      h("div", { class: "panel" }, h("h3", {}, "Sync"), sync, h("div", {}, h("button", { class: "btn", onclick: verifyDialog }, "Verify where my keys are stored")), h("p", { class: "muted" }, fire ? "Use the same master key on every machine that shares this Firebase project." : "To sync across machines, create a Firebase project and start UAKS with its service account. The README walks through it."))),
    others);
}

function localVaultNotice() {
  const lv = ui.S.localVault;
  if (!lv?.found) return null;
  if (lv.error) return h("div", { class: "notice" }, h("h3", {}, "Keys found on this computer"), h("p", {}, lv.error));
  const m = lv.missing;
  if (!m?.total) return null;
  const btn = h("button", {
    class: "btn primary",
    onclick: async (e) => {
      const b = e.currentTarget;
      b.disabled = true;
      try {
        const r = await api("POST", "/sync/import-local", {});
        toast(r.message || "Imported.");
        await refresh();
      } catch (ex) {
        if (ex.message !== "auth") toast(ex.message, "error");
        b.disabled = false;
      }
    },
  }, `Import ${plural(m.keys, "key")} into Firebase`);
  return h("div", { class: "notice" },
    h("h3", {}, "Your earlier keys are not in Firebase yet"),
    h("p", {}, `This computer has a local vault with ${plural(m.keys, "key")}, ${plural(m.providers, "provider")}, ${plural(m.clients, "client key")} and ${plural(m.aliases, "route")} that Firebase does not have. Nothing was deleted: switching to Firebase starts from an empty vault. Import them to save them to Firebase, encrypted. The local copy stays as a backup.`),
    h("div", {}, btn));
}

async function verifyDialog(e) {
  const btn = e?.currentTarget;
  if (btn) btn.disabled = true;
  try {
    const r = await api("POST", "/sync/verify");
    const rows = r.keys.length
      ? h("div", { class: "scroll" }, h("table", { class: "ledger", "aria-label": "Provider keys stored in Firebase" },
          h("thead", {}, h("tr", {}, ["Provider", "Key", "Stored at", "Encrypted", "Decrypts"].map((t) => h("th", {}, t)))),
          h("tbody", {}, r.keys.map((k) => h("tr", {},
            h("td", {}, k.providerId),
            h("td", { class: "mono nw" }, `${k.label}, \u2022\u2022\u2022\u2022${k.last4}`),
            h("td", { class: "mono" }, k.path),
            h("td", {}, k.encrypted ? h("span", { class: "chip ok" }, "Yes") : h("span", { class: "chip off" }, "No")),
            h("td", {}, k.decrypts ? h("span", { class: "chip ok" }, "Yes") : h("span", { class: "chip off" }, "No")))))))
      : null;
    await modal({
      title: r.inFirebase ? "Where your keys are stored" : "Your keys are not in Firebase",
      cancel: "Close",
      submit: null,
      wide: true,
      body: [
        h("p", { class: r.ok ? "chip ok" : "form-error" }, r.message),
        r.inFirebase
          ? h("p", { class: "muted" }, `Read straight from Firebase project ${r.projectId || "(default)"}, namespace ${r.namespace}. A test write ${r.probe.ok ? "worked" : "failed"} (${r.probe.ms} ms). Firebase holds ${plural(r.counts.keys, "provider key")}, ${plural(r.counts.providers, "provider")}, ${plural(r.counts.clients, "client key")} and ${plural(r.counts.aliases, "route")}.`)
          : h("p", { class: "muted" }, `${plural(r.counts.keys, "key")} on this computer. ${r.howTo}`),
        rows,
        r.problems.length > 1 || (r.problems.length && !r.ok) ? h("div", { class: "attempts" }, r.problems.map((x) => h("span", { class: "sub bad" }, x))) : null,
        r.inFirebase ? h("p", { class: "muted" }, `Look for yourself: ${r.console}. Each key document contains only ciphertext (it starts with v1:).`) : null,
      ],
    });
  } catch (ex) {
    if (ex.message !== "auth") toast(ex.message, "error");
  } finally {
    if (btn) btn.disabled = false;
  }
}

// ---------- router ----------
const ROUTES = { "": viewOverview, providers: viewProviders, routes: viewRoutes, clients: viewClients, connect: viewConnect, settings: viewSettings };
function render() {
  if (!ui.S) return;
  const r = location.hash.replace(/^#\/?/, "").split("/")[0];
  document.querySelectorAll("#nav a").forEach((a) => (a.dataset.route === r ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current")));
  const scroll = window.scrollY;
  $("#view").replaceChildren((ROUTES[r] || viewOverview)());
  window.scrollTo(0, scroll);
  const S = ui.S;
  const fire = S.store.kind === "firestore";
  $("#sync").replaceChildren(h("strong", {}, fire ? "Firebase sync on" : "This computer only"), fire ? (S.store.state === "error" ? "Sync error. Open Settings." : `Updated ${ago(S.store.lastSyncAt)}`) : "Keys are in an encrypted local file.");
  drawPulse();
}
window.addEventListener("hashchange", () => { render(); pollStats(); window.scrollTo(0, 0); });

function tick() {
  document.querySelectorAll(".cd").forEach((el) => {
    const u = Number(el.dataset.until);
    el.textContent = countdown(u);
    if (u <= nowSrv() && !el.dataset.done) {
      el.dataset.done = "1";
      setTimeout(() => refresh().catch(() => {}), 700);
    }
  });
}
function startPolling() {
  if (ui.polling) return;
  ui.polling = true;
  setInterval(pollStats, 2000);
  setInterval(() => { if (!document.hidden && !document.querySelector("dialog[open]")) refresh().catch(() => {}); }, 5000);
  setInterval(tick, 1000);
}
async function boot() {
  if (!ui.token) return showLogin();
  try {
    await refresh();
    showShell();
    await pollStats();
    startPolling();
  } catch (e) {
    if (e.message !== "auth") showLogin("Could not load the dashboard: " + e.message);
  }
}
$("#login-form").addEventListener("submit", (e) => {
  e.preventDefault();
  ui.token = $("#login-token").value.trim();
  sessionStorage.setItem("uaks-admin", ui.token);
  $("#login-token").value = "";
  boot();
});
boot();

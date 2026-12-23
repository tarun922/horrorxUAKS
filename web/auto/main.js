import { api } from "./api.js";
import { $, h, say } from "./dom.js";
import { card } from "./card.js";
import { drawInline, bindInline } from "./inline.js";
import { drawMulti, bindMulti } from "./multi.js";
import { bindTune } from "./tune.js";
import { picker } from "./picker.js";
import { catalog, groupOf } from "./catalog.js";
import { exportFile, importFile } from "./tools.js";

let cfg;
let defaults;
let saved = "";

function draw() {
  $("enabled").checked = cfg.enabled;
  $("judge").replaceChildren(picker({ placeholder: "provider/model or route", value: cfg.judge, onPick: (v) => (cfg.judge = v) }));
  $("saver").checked = !!cfg.saver;
  $("smart").checked = !!cfg.smart;
  drawMulti(cfg);
  drawInline(cfg);
  $("cards").replaceChildren(...cfg.categories.map((_, i) => card(cfg, i, draw)));
}

/** every action reports its own failure on screen */
const on = (id, type, fn) =>
  $(id).addEventListener(type, async (e) => {
    try {
      if (!cfg) throw new Error("Configuration did not load. Reload the page.");
      say("");
      await fn(e);
    } catch (err) {
      say(err.message, "bad");
      $("msg").scrollIntoView({ block: "nearest" });
    }
  });

bindMulti(on, () => cfg);
bindInline(on, () => cfg, draw);
bindTune(on, () => cfg, (next) => (Object.assign(cfg, next), draw()));
on("enabled", "change", (e) => (cfg.enabled = e.target.checked));
function setModels(list) {
  catalog.models = list;
  const providers = new Set(list.filter((m) => m.includes("/")).map(groupOf)).size;
  $("total").textContent = `${list.length} models and routes from ${providers} providers`;
}
on("refresh", "click", async () => {
  say("Asking your providers for their models…");
  const d = await api("/auto/refresh", "POST", {});
  setModels(d.models);
  draw();
  say(d.failed.length ? `Updated. Could not reach: ${d.failed.join(", ")}` : "Model list updated.", d.failed.length ? "bad" : "good");
});
on("saver", "change", (e) => (cfg.saver = e.target.checked));
on("free", "click", () => {
  const free = catalog.models.filter((m) => m.endsWith(":free"));
  if (!free.length) throw new Error("No :free models found. Refresh your provider's model list on the dashboard.");
  // strongest-looking names first for hard work, small ones first for quick questions
  const small = (m) => /mini|small|flash|nano|lite|8b/i.test(m);
  const big = [...free].sort((a, b) => small(a) - small(b));
  const fast = [...free].sort((a, b) => small(b) - small(a));
  for (const c of cfg.categories) c.targets = (c.name === "quick" ? fast : big).slice(0, 6);
  cfg.saver = true;
  draw();
  say("Filled. Check the order, then Save.");
});
on("add", "click", () => {
  cfg.categories.push({ name: `category-${cfg.categories.length + 1}`, keywords: [], targets: [], mode: "single" });
  draw();
});
on("reset", "click", () => {
  if (!confirm("Replace everything here with the defaults?")) return;
  cfg = structuredClone(defaults);
  draw();
});
on("export", "click", () => exportFile(cfg));
on("import", "change", async (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  cfg = { enabled: true, judge: "", ...(await importFile(file)) };
  draw();
  say("Imported. Press Save to keep it.");
});
on("test", "click", async () => {
  const p = await api("/auto/preview", "POST", { auto: cfg, text: $("sample").value });
  $("result").textContent = `${p.category} · ${p.mode} · ${p.targets.join(" → ") || "no models yet"}${p.judge ? ` · judge ${p.judge}` : ""}`;
});
on("save", "click", async () => {
  $("save").disabled = true;
  try {
    const d = await api("/settings", "PUT", { auto: cfg });
    cfg = d.settings.auto;
    saved = JSON.stringify(cfg);
    draw();
    say("Saved.", "good");
  } finally {
    $("save").disabled = false;
  }
});
window.addEventListener("beforeunload", (e) => cfg && JSON.stringify(cfg) !== saved && e.preventDefault());

try {
  const d = await api("/auto");
  cfg = d.auto;
  defaults = d.defaults;
  saved = JSON.stringify(cfg);
  setModels(d.models);
  draw();
} catch (err) {
  say(err.message, "bad");
}

import { api } from "./api.js";
import { $, h, say } from "./dom.js";
import { card } from "./card.js";
import { drawMulti, bindMulti } from "./multi.js";
import { exportFile, importFile } from "./tools.js";

let cfg;
let defaults;
let saved = "";

function draw() {
  $("enabled").checked = cfg.enabled;
  $("judge").value = cfg.judge;
  drawMulti(cfg);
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
on("enabled", "change", (e) => (cfg.enabled = e.target.checked));
on("judge", "change", (e) => (cfg.judge = e.target.value.trim()));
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
  $("models").replaceChildren(...d.models.map((m) => h("option", { value: m })));
  draw();
} catch (err) {
  say(err.message, "bad");
}

import { api } from "./api.js";
import { $, h, say } from "./dom.js";
import { catalog } from "./catalog.js";

export function bindTune(on, get, apply) {
  on("smart", "change", (e) => (get().smart = e.target.checked));
  on("tune", "click", async () => {
    const cfg = get();
    const used = [...cfg.categories.flatMap((c) => c.targets), ...(cfg.inline?.models || []), ...(cfg.multi?.models || [])];
    const free = catalog.models.filter((m) => m.endsWith(":free"));
    const models = [...new Set([...used, ...free])].slice(0, 12);
    if (!models.length) throw new Error("Nothing to test. Add models to a category or refresh your model list first.");
    if (!confirm(`Test ${models.length} models with 3 short questions each (${models.length * 3} requests)? It takes about a minute.`)) return;
    $("tune").disabled = true;
    say(`Testing ${models.length} models…`);
    try {
      const d = await api("/auto/tune", "POST", { models, auto: cfg });
      $("tune-results").replaceChildren(...d.results.sort((a, b) => b.correct - a.correct || a.ms - b.ms).map((r) => h("div", { className: "chip" }, h("b", { textContent: `${r.correct}/3` }), h("span", {}, r.model, h("small", { textContent: r.answered ? `${r.ms} ms` : "no answer" })))));
      if (confirm("Use these results to fill the categories, the fast models and the judge? You can still change everything before saving.")) apply(d.suggested);
      say("Done. Check the lists, then press Save.", "good");
    } finally {
      $("tune").disabled = false;
    }
  });
}

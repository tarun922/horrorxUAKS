import { $ } from "./dom.js";
import { picker } from "./picker.js";
import { chips } from "./chips.js";
import { catalog } from "./catalog.js";

const FAST = /flash|mini|small|nano|lite|codestral|haiku|instant|\b([1-9]|1[0-4])b\b/i;

export function drawInline(cfg) {
  cfg.inline ||= { models: [], race: 2, maxTokens: 64, timeoutMs: 3000, cache: true };
  const i = cfg.inline;
  const redraw = () => drawInline(cfg);
  $("inline-chips").replaceChildren(chips(i.models, redraw, "No fast models yet. Add some, or press Suggest."));
  $("inline-add").replaceChildren(picker({ placeholder: i.models.length < 4 ? "Add a fast model" : "4 models chosen", keep: false, onPick: (v) => (!i.models.includes(v) && i.models.length < 4 && i.models.push(v), redraw()) }));
  const raw = i.rawModels ||= [];
  $("raw-chips").replaceChildren(chips(raw, redraw, "None. Add local or base completion models if you use Zed edit predictions."));
  $("raw-add").replaceChildren(picker({ placeholder: "Add a completion model", keep: false, onPick: (v) => (!raw.includes(v) && raw.length < 4 && raw.push(v), redraw()) }));
  const emb = i.embedModels ||= [];
  $("embed-chips").replaceChildren(chips(emb, redraw, "None. Add embedding models if your editor indexes code."));
  $("embed-add").replaceChildren(picker({ placeholder: "Add an embedding model", keep: false, onPick: (v) => (!emb.includes(v) && emb.length < 4 && emb.push(v), redraw()) }));
  $("inline-race").value = String(i.race);
  $("inline-tokens").value = i.maxTokens;
  $("inline-timeout").value = i.timeoutMs;
  $("inline-cache").checked = i.cache !== false;
}

export function bindInline(on, get, draw) {
  on("inline-race", "change", (e) => (get().inline.race = Number(e.target.value)));
  on("inline-tokens", "change", (e) => (get().inline.maxTokens = Number(e.target.value)));
  on("inline-timeout", "change", (e) => (get().inline.timeoutMs = Number(e.target.value)));
  on("inline-cache", "change", (e) => (get().inline.cache = e.target.checked));
  on("inline-suggest", "click", () => {
    const found = catalog.models.filter((m) => m.includes("/") && FAST.test(m)).slice(0, 4);
    if (!found.length) throw new Error("No fast-looking models in your list. Press Refresh models, or add a flash, mini or small model by hand.");
    get().inline.models = found;
    draw();
  });
}

import { $ } from "./dom.js";
import { picker } from "./picker.js";
import { chips } from "./chips.js";

export function drawMulti(cfg) {
  cfg.multi ||= { models: [], lead: "", waitSeconds: 45 };
  const m = cfg.multi;
  const redraw = () => drawMulti(cfg);
  $("multi-chips").replaceChildren(chips(m.models, redraw, "No models chosen: your first enabled routes are used."));
  $("multi-add").replaceChildren(picker({ placeholder: m.models.length < 3 ? "Add a model (up to 3)" : "3 models chosen", keep: false, onPick: (v) => (!m.models.includes(v) && m.models.length < 3 && m.models.push(v), redraw()) }));
  $("multi-lead").replaceChildren(picker({ placeholder: "First model above if empty", value: m.lead, onPick: (v) => (m.lead = v) }));
  $("multi-review").checked = m.review !== false;
  $("multi-wait").value = m.waitSeconds;
}

export function bindMulti(on, get) {
  on("multi-review", "change", (e) => (get().multi.review = e.target.checked));
  on("multi-wait", "change", (e) => (get().multi.waitSeconds = Number(e.target.value)));
}

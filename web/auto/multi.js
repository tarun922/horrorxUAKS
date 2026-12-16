import { $ } from "./dom.js";

export function drawMulti(cfg) {
  cfg.multi ||= { models: [], lead: "", waitSeconds: 45 };
  $("multi-models").value = cfg.multi.models.join(", ");
  $("multi-lead").value = cfg.multi.lead;
  $("multi-wait").value = cfg.multi.waitSeconds;
}

export function bindMulti(on, get) {
  on("multi-models", "change", (e) => (get().multi.models = e.target.value.split(",").map((s) => s.trim()).filter(Boolean)));
  on("multi-lead", "change", (e) => (get().multi.lead = e.target.value.trim()));
  on("multi-wait", "change", (e) => (get().multi.waitSeconds = Number(e.target.value)));
}

import { h } from "./dom.js";

const field = (label, props) => h("label", {}, label, h("input", props));
const button = (text, onclick) => h("button", { type: "button", className: "btn small", textContent: text, onclick });

export function card(cfg, i, redraw) {
  const c = cfg.categories[i];
  const move = (d) => {
    const list = cfg.categories;
    if (!list[i + d]) return;
    [list[i], list[i + d]] = [list[i + d], list[i]];
    redraw();
  };
  const chips = c.targets.map((t, n) =>
    h("span", { className: "chip" }, `${n + 1}. ${t}`, h("button", { type: "button", textContent: "✕", ariaLabel: `Remove ${t}`, onclick: () => (c.targets.splice(n, 1), redraw()) }))
  );
  const add = h("input", { placeholder: "Add model, then press Enter" });
  add.setAttribute("list", "models");
  add.addEventListener("change", () => {
    const v = add.value.trim();
    if (v && !c.targets.includes(v)) c.targets.push(v);
    redraw();
  });
  const mode = h("select", { onchange: (e) => (c.mode = e.target.value) }, h("option", { value: "single", textContent: "Single: try in order" }), h("option", { value: "council", textContent: "Council: draft, then judge" }));
  mode.value = c.mode;

  return h("section", { className: "panel" },
    h("div", { className: "row" }, h("h2", { textContent: c.name || "unnamed" }), button("↑", () => move(-1)), button("↓", () => move(1)), button("Delete", () => confirm(`Delete "${c.name}"?`) && (cfg.categories.splice(i, 1), redraw()))),
    field("Name", { value: c.name, onchange: (e) => ((c.name = e.target.value.trim()), redraw()) }),
    field("Keywords (comma separated)", { value: c.keywords.join(", "), onchange: (e) => (c.keywords = e.target.value.split(",").map((s) => s.trim()).filter(Boolean)) }),
    field("Also catch messages up to this many characters", { type: "number", min: 0, value: c.maxChars || "", onchange: (e) => (c.maxChars = Number(e.target.value) || undefined) }),
    h("label", {}, "Mode", mode),
    h("div", { className: "row" }, ...chips, c.targets.length ? null : h("span", { className: "sub", textContent: "No models yet: all enabled routes are used." })),
    add
  );
}

import { h } from "./dom.js";
import { groupOf, labelOf } from "./catalog.js";

/** ordered list of chosen models with remove buttons */
export function chips(list, redraw, empty) {
  if (!list.length) return h("p", { className: "sub", textContent: empty });
  return h("div", { className: "row" }, ...list.map((m, i) =>
    h("span", { className: "chip" },
      h("b", { textContent: i + 1 }),
      h("span", {}, labelOf(m), h("small", { textContent: groupOf(m) })),
      h("button", { type: "button", textContent: "✕", ariaLabel: `Remove ${m}`, onclick: () => (list.splice(i, 1), redraw()) }))));
}

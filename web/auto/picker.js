/** searchable dropdown, grouped by provider */
import { h } from "./dom.js";
import { catalog, groupOf, labelOf } from "./catalog.js";

export function picker({ placeholder, value = "", keep = true, onPick }) {
  const input = h("input", { value, placeholder, autocomplete: "off", role: "combobox" });
  const list = h("div", { className: "menu", hidden: true, role: "listbox" });
  const free = h("input", { type: "checkbox" });
  const rows = h("div", { className: "menu-rows" });
  list.append(h("label", { className: "menu-free" }, free, "Free only"), rows);
  let shown = [];
  let at = 0;

  const close = () => (list.hidden = true);
  const pick = (m) => {
    input.value = keep ? m : "";
    close();
    onPick(m);
  };
  const mark = () => rows.querySelectorAll("button").forEach((b, i) => b.classList.toggle("on", i === at));

  function render(query = "") {
    const q = query.toLowerCase();
    const found = catalog.models.filter((m) => m.toLowerCase().includes(q) && (!free.checked || m.endsWith(":free")));
    found.sort((a, b) => groupOf(a).localeCompare(groupOf(b)));
    shown = found.slice(0, 150);
    at = 0;
    let group = "";
    const out = [];
    for (const m of shown) {
      if (groupOf(m) !== group) out.push(h("div", { className: "menu-group", textContent: (group = groupOf(m)) }));
      out.push(h("button", { type: "button", tabIndex: -1, onclick: () => pick(m) }, h("span", { textContent: labelOf(m).replace(/:free$/, "") }), m.endsWith(":free") ? h("em", { textContent: "free" }) : null));
    }
    if (!shown.length) out.push(h("p", { className: "sub", textContent: catalog.models.length ? "No match. Press Enter to use what you typed." : "No models yet. Press Refresh models." }));
    if (found.length > shown.length) out.push(h("p", { className: "sub", textContent: `${found.length - shown.length} more. Type to narrow.` }));
    rows.replaceChildren(...out);
    list.hidden = false;
    mark();
  }

  input.addEventListener("focus", () => render());
  input.addEventListener("click", () => render());
  input.addEventListener("input", () => render(input.value));
  input.addEventListener("change", () => !keep || pick(input.value.trim()));
  free.addEventListener("change", () => render(keep ? "" : input.value));
  input.addEventListener("keydown", (e) => {
    if (e.key === "Escape") close();
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      at = Math.max(0, Math.min(shown.length - 1, at + (e.key === "ArrowDown" ? 1 : -1)));
      mark();
      rows.querySelector("button.on")?.scrollIntoView({ block: "nearest" });
    }
    if (e.key === "Enter") {
      e.preventDefault();
      const m = !list.hidden && shown[at] ? shown[at] : input.value.trim();
      if (m) pick(m);
    }
  });

  const box = h("div", { className: "picker" }, input, list);
  // keep the focus on the input while the menu is clicked
  list.addEventListener("mousedown", (e) => e.target.closest("button") && e.preventDefault());
  box.addEventListener("focusout", (e) => box.contains(e.relatedTarget) || close());
  return box;
}

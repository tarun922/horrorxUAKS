import { api } from "../auto/api.js";
import { $, h } from "../auto/dom.js";
import { busy, toast } from "./toast.js";

const LABELS = { web_search: "Web search (DuckDuckGo)", fetch_page: "Read web pages", calculate: "Calculator", current_time: "Clock" };

function row(title, about, on, set) {
  const box = h("input", { type: "checkbox", checked: on, role: "switch" });
  box.onchange = () => busy(box, async () => {
    try {
      await set(box.checked);
    } catch (e) {
      box.checked = !box.checked;
      throw e;
    }
  });
  return h("label", { className: "switch-row" }, h("span", {}, h("b", { textContent: title }), h("small", { textContent: about })), h("span", { className: "switch" }, box, h("i")));
}

export async function drawTools(servers) {
  const { tools, builtin } = await api("/plugins/tools");
  const save = async () => void (await api("/settings", "PUT", { tools }));
  const flip = (obj, key) => async (v) => ((obj[key] = v), await save(), toast(`${v ? "Switched on" : "Switched off"}.`, "good"));
  const rows = [
    row("Use tools", "Master switch for all tools below", tools.enabled, flip(tools, "enabled")),
    row("Tools on uaks/auto too", "Chat apps that send no tools get these automatically", tools.inject, flip(tools, "inject")),
    ...builtin.map((n) => row(LABELS[n] || n, "Built-in tool", tools.builtin[n] !== false, flip(tools.builtin, n))),
    row("Skills", "Guides the model can look up and follow", tools.skills, flip(tools, "skills")),
    ...servers.map((s) => row(s.name, `MCP server · ${s.tools.length} tools`, tools.mcp[s.name] !== false, flip(tools.mcp, s.name))),
  ];
  $("toolrows").replaceChildren(...rows);
}

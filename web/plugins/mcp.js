import { api } from "../auto/api.js";
import { $, h } from "../auto/dom.js";
import { busy, toast } from "./toast.js";

const PRESETS = [
  ["memory", "Remembers facts between chats", "server-memory"],
  ["thinking", "Step by step reasoning", "server-sequential-thinking"],
  ["everything", "Demo tools for testing", "server-everything"],
];

export function drawServers(servers, reload) {
  $("servers").replaceChildren(...(servers.length ? servers.map((s) => h("div", { className: "item" },
    h("span", { className: `dot ${s.tools.length ? "ok" : ""}` }),
    h("div", {}, h("b", { textContent: s.name }), h("small", { textContent: s.tools.length ? `${s.tools.length} tools ready` : "Not connected. Check the command." })),
    h("button", { type: "button", className: "btn small danger", textContent: "Remove", onclick: (e) => confirm(`Remove ${s.name}?`) && busy(e.target, async () => { await api(`/plugins/mcp/${s.name}`, "DELETE"); await reload(); }) })
  )) : [h("p", { className: "sub", textContent: "No servers yet. Add one below." })]));
}

export function bindMcp(reload) {
  const add = (button, config) => busy(button, async () => {
    toast("Starting the server. The first start can take a minute.");
    await api("/plugins/mcp", "POST", config);
    await reload();
    toast("Server added.", "good");
  });
  $("presets").replaceChildren(...PRESETS.map(([name, about, pkg]) => {
    const b = h("button", { type: "button", className: "preset" }, h("b", { textContent: `+ ${name}` }), h("small", { textContent: about }));
    b.onclick = () => add(b, { mcpServers: { [name]: { command: "npx", args: ["-y", `@modelcontextprotocol/${pkg}`] } } });
    return b;
  }));
  $("add").onclick = () => {
    try {
      add($("add"), JSON.parse($("json").value));
    } catch {
      toast("That is not valid JSON.", "bad");
    }
  };
}

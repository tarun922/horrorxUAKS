import { api } from "../auto/api.js";
import { $, h } from "../auto/dom.js";
import { toast, busy } from "../plugins/toast.js";

let data;
const save = async () => void (await api("/settings", "PUT", { safety: data.safety }));

function approvals() {
  $("approvals").replaceChildren(...(data.approvals.length ? data.approvals.map((r) => h("div", { className: "item" },
    h("div", {}, h("b", { textContent: `${r.client} wants to run ${r.tool}` }), h("small", { textContent: r.args })),
    h("button", { type: "button", className: "btn small primary", textContent: "Approve", onclick: (e) => decide(e.target, r.id, true) }),
    h("button", { type: "button", className: "btn small danger", textContent: "Deny", onclick: (e) => decide(e.target, r.id, false) }))) : [h("p", { className: "sub", textContent: "Nothing waiting." })]));
}

const decide = (button, id, allow) => busy(button, async () => {
  await api(`/approvals/${id}`, "POST", { allow });
  await refresh();
});

function access() {
  const box = (client, tool) => {
    const list = data.safety.access[client];
    const input = h("input", { type: "checkbox", checked: !list || list.includes(tool) });
    input.onchange = () => busy(input, async () => {
      const now = new Set(data.safety.access[client] || data.tools);
      input.checked ? now.add(tool) : now.delete(tool);
      if (now.size >= data.tools.length) delete data.safety.access[client];
      else data.safety.access[client] = [...now];
      await save();
    });
    return h("label", { className: "chip" }, input, tool);
  };
  $("access").replaceChildren(...(data.clients.length ? data.clients.map((c) => h("details", { className: "item" }, h("summary", { textContent: c }), h("div", { className: "row" }, ...data.tools.map((t) => box(c, t))))) : [h("p", { className: "sub", textContent: "No client keys yet." })]));
}

function budgets() {
  $("budgets").replaceChildren(...data.clients.map((c) => {
    const b = data.safety.budgets[c] || { requests: 0, tokens: 0 };
    const u = data.usage[c] || { requests: 0, tokens: 0 };
    const field = (name) => h("input", { type: "number", min: 0, value: b[name], ariaLabel: `${c} ${name} per day`, onchange: (e) => (data.safety.budgets[c] = { ...b, ...data.safety.budgets[c], [name]: Number(e.target.value) }) });
    return h("div", { className: "item" }, h("div", {}, h("b", { textContent: c }), h("small", { textContent: `Today: ${u.requests} requests, ${u.tokens} tokens` })), h("label", {}, "Requests", field("requests")), h("label", {}, "Tokens", field("tokens")));
  }));
}

function health() {
  const rows = Object.entries(data.health).sort((a, b) => a[1].ms - b[1].ms);
  $("health").replaceChildren(...(rows.length ? rows.map(([m, s]) => h("div", { className: "item" }, h("div", {}, h("b", { textContent: m }), h("small", { textContent: `${s.ms} ms · ${s.ok} ok · ${s.fail} failed` })))) : [h("p", { className: "sub", textContent: "No requests yet." })]));
}

async function refresh() {
  data = await api("/safety");
  approvals();
  $("approve").value = data.safety.approve;
}

$("approve").onchange = (e) => busy(e.target, async () => ((data.safety.approve = e.target.value), await save(), toast("Saved.", "good")));
$("save").onclick = (e) => busy(e.target, async () => (await save(), toast("Limits saved.", "good")));
refresh().then(() => (access(), budgets(), health())).catch((e) => toast(e.message, "bad"));
// new approval requests appear without a reload
setInterval(() => !document.hidden && refresh().catch(() => {}), 2500);

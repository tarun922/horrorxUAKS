import { api } from "../auto/api.js";
import { $, h } from "../auto/dom.js";
import { busy, toast } from "./toast.js";

let asked = 0;

export async function drawSkills(total, reload) {
  const turn = ++asked;
  const d = await api("/plugins/search", "POST", { q: $("search").value });
  if (turn !== asked) return; // a newer search is on its way
  $("count").textContent = `${total} installed` + (d.total > d.skills.length ? ` · showing ${d.skills.length} of ${d.total}` : "");
  $("skills").replaceChildren(...(d.skills.length ? d.skills.map((s) => h("div", { className: "item" },
    h("div", {}, h("b", { textContent: s.name }), h("small", { textContent: s.description })),
    h("button", { type: "button", className: "btn small ghost", textContent: "✕", ariaLabel: `Remove ${s.name}`, onclick: (e) => confirm(`Remove ${s.name}?`) && busy(e.target, async () => { await api(`/plugins/skills/${s.name}`, "DELETE"); await reload(); }) }))) : [h("p", { className: "sub", textContent: total ? "No match." : "No skills yet. Press Install." })]));
}

function show(job) {
  const running = job?.state === "running";
  $("progress").hidden = !job;
  $("step").textContent = job ? job.step + (job.total ? ` (${job.done}/${job.total})` : "") : "";
  const bar = $("bar");
  if (running && !job.total) bar.removeAttribute("value"); // moving bar while the size is unknown
  else bar.value = job?.total ? job.done / job.total : 1;
  $("install").disabled = running;
  $("install").classList.toggle("busy", running);
}

/** follows a running install until it ends, also after a page reload */
export async function follow(job, reload) {
  show(job);
  if (job?.state !== "running") return;
  while (job.state === "running") {
    await new Promise((ok) => setTimeout(ok, 500));
    job = (await api("/plugins/job")).job;
    show(job);
  }
  toast(job.step, job.state === "done" ? "good" : "bad");
  await reload();
}

export function bindSkills(reload, total) {
  let timer;
  $("search").oninput = () => {
    clearTimeout(timer);
    timer = setTimeout(() => drawSkills(total(), reload).catch((e) => toast(e.message, "bad")), 200);
  };
  $("install").onclick = async () => {
    try {
      show({ state: "running", step: "Starting", total: 0 });
      const { job } = await api("/plugins/skills", "POST", { repo: $("repo").value.trim(), filter: $("filter").value.trim() });
      await follow(job, reload);
    } catch (e) {
      show({ state: "failed", step: e.message });
      toast(e.message, "bad");
    }
  };
}

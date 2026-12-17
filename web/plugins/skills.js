import { api } from "../auto/api.js";
import { $, h } from "../auto/dom.js";
import { busy, toast } from "./toast.js";

let all = [];

export function drawSkills(skills, reload) {
  all = skills;
  const q = $("search").value.toLowerCase();
  const found = all.filter((s) => `${s.name} ${s.description}`.toLowerCase().includes(q));
  $("count").textContent = `${all.length} installed${found.length > 50 ? ` · showing 50 of ${found.length}` : ""}`;
  $("skills").replaceChildren(...found.slice(0, 50).map((s) => h("div", { className: "item" },
    h("div", {}, h("b", { textContent: s.name }), h("small", { textContent: s.description })),
    h("button", { type: "button", className: "btn small ghost", textContent: "✕", ariaLabel: `Remove ${s.name}`, onclick: (e) => confirm(`Remove ${s.name}?`) && busy(e.target, async () => { await api(`/plugins/skills/${s.name}`, "DELETE"); await reload(); }) }))));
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

export function bindSkills(reload) {
  $("search").oninput = () => drawSkills(all, reload);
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

/** skill installs run in the background so the page can show progress */
import { HttpError } from "../util.js";
import { installSkills } from "./install.js";

const jobs = new Map();
export const jobOf = (dir) => jobs.get(dir) || null;

export function startInstall(dir, repo, filter) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new HttpError(400, "Give the repository as owner/repo.");
  if (jobs.get(dir)?.state === "running") throw new HttpError(409, "An install is already running.");
  const job = { state: "running", repo, step: "Starting", done: 0, total: 0 };
  jobs.set(dir, job);
  installSkills(dir, repo, filter, (p) => Object.assign(job, p))
    .then(({ count }) => Object.assign(job, { state: "done", step: count ? `Added ${count} skills` : "Nothing new to add (already installed, or no name matched)" }))
    .catch((e) => Object.assign(job, { state: "failed", step: e.message }));
  return job;
}

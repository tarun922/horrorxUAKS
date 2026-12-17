/** uaks/auto and uaks/multi pick models themselves, so a limited client key must limit those picks too */
import { matchesAny } from "../util.js";

export function narrow(args) {
  const { allowed, ...rest } = args;
  if (!String(args.body.model).startsWith("uaks/") || !allowed) return rest;
  const list = [].concat(allowed);
  const concrete = list.filter((m) => !m.startsWith("uaks/"));
  if (!concrete.length || concrete.includes("*")) return rest;
  return { ...rest, allow: (t) => (t.via && matchesAny(concrete, t.via)) || matchesAny(concrete, `${t.provider}/${t.model}`) };
}

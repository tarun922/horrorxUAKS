/** repairs a request when a model refuses a reasoning parameter; returns null when nothing can be changed */
const KEYS = ["reasoning", "reasoning_effort", "enable_thinking", "thinking", "chat_template_kwargs"];
const PARAM_ERROR = /unsupported parameter|reasoning is mandatory|unknown (parameter|field)|unrecognized (request )?argument/i;

export function adaptPayload(payload, status, message) {
  if ((status !== 400 && status !== 422) || !PARAM_ERROR.test(message || "")) return null;
  const present = KEYS.filter((k) => k in payload);
  if (!present.length) return null;
  const next = { ...payload };
  for (const k of present) delete next[k];
  return next;
}

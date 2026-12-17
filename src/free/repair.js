import { adaptPayload } from "../core/adapt.js";
import { emulate } from "./tools.js";
import { trim } from "./trim.js";

const NO_TOOLS = /(tool|function).{0,60}(not support|unsupported|not available|not enabled)|(not support|unsupported|no endpoints).{0,60}(tool|function)/i;
const TOO_LONG = /context.{0,30}(length|window)|maximum context|too many tokens|reduce the length|prompt is too long/i;

/** returns a changed request worth one more try, or null */
export function repair(payload, status, message) {
  const adapted = adaptPayload(payload, status, message);
  if (adapted) return { payload: adapted };
  if (![400, 404, 413, 422].includes(status)) return null;
  if (payload.tools?.length && NO_TOOLS.test(message || "")) return { payload: emulate(payload), tools: payload.tools };
  if (status !== 404 && TOO_LONG.test(message || "")) {
    const messages = trim(payload.messages);
    if (messages) return { payload: { ...payload, messages } };
  }
  return null;
}

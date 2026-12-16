/** true when an answer looks cut off: hit the token limit or left a code block open */
export function looksBroken(result) {
  try {
    const c = JSON.parse(result.out.buf.toString("utf8")).choices[0];
    if (c.message.tool_calls?.length) return false;
    const fences = (c.message.content || "").match(/^\s*```/gm)?.length || 0;
    return c.finish_reason === "length" || fences % 2 === 1;
  } catch {
    return true;
  }
}

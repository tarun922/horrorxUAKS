/** drops the oldest half of a conversation when a small model cannot hold it */
export function trim(messages = []) {
  const system = messages.filter((m) => m.role === "system");
  const rest = messages.filter((m) => m.role !== "system");
  // start again at a user message so tool calls and their results stay together
  let cut = Math.ceil(rest.length / 2);
  while (cut < rest.length && rest[cut].role !== "user") cut++;
  return cut > 0 && cut < rest.length ? [...system, ...rest.slice(cut)] : null;
}

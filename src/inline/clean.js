/** turns a model's answer into only the text to insert at the cursor */
const overlap = (a, b) => {
  // longest end of a that is also the start of b
  for (let k = Math.min(a.length, b.length, 200); k > 0; k--) if (a.endsWith(b.slice(0, k))) return k;
  return 0;
};

export function cleanInsert(text, prefix = "", suffix = "") {
  let t = String(text || "").replace(/^\s*```[\w+-]*\n?/, "").replace(/\n?```\s*$/, "").replace(/<\/?CURSOR>/g, "");
  const before = overlap(prefix, t);
  if (before >= 3) t = t.slice(before); // the model repeated what is already before the cursor (1-2 letters are more likely real text)
  const tail = overlap(t, suffix.replace(/^\s+/, ""));
  if (tail && t.length > tail) t = t.slice(0, -tail); // ... or what comes after it
  return t;
}

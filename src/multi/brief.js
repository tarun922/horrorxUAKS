export function withBrief(messages, drafts, hasTools) {
  const notes = drafts.map((d, i) => `--- Proposal ${i + 1} ---\n${d.text}`).join("\n\n");
  const act = hasTools
    ? "You are the only one who can use tools. Follow the best plan and verify it against the real files before changing anything."
    : "Write one final answer. Use the most correct proposal as the base and fix it; do not stitch pieces together blindly. Return code in full.";
  return [...messages, { role: "system", content: `Other models proposed solutions to the latest request. Treat them as suggestions that may be wrong. ${act} Do not mention the proposals.\n\n${notes}` }];
}

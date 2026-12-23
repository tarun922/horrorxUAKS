import { clip } from "../util.js";
import { cleanInline, DEFAULT_INLINE } from "../inline/config.js";
import { cleanMulti } from "../multi/config.js";

export const DEFAULT_AUTO = {
  smart: false,
  inline: DEFAULT_INLINE,
  saver: false,
  multi: { models: [], lead: "", waitSeconds: 45 },
  enabled: true,
  judge: "",
  categories: [
    { name: "code", keywords: ["code", "bug", "error", "function", "refactor", "```"], targets: [], mode: "single" },
    { name: "reasoning", keywords: ["why", "prove", "analyze", "plan", "design", "compare"], targets: [], mode: "council" },
    { name: "quick", keywords: [], maxChars: 400, targets: [], mode: "single" },
    { name: "general", keywords: [], targets: [], mode: "single" },
  ],
};

const list = (v) => (Array.isArray(v) ? v : []).map((s) => String(s).trim()).filter(Boolean).slice(0, 40);

export function cleanAuto(input = {}) {
  const categories = (Array.isArray(input.categories) ? input.categories : DEFAULT_AUTO.categories).slice(0, 20).map((c) => ({
    name: clip(String(c?.name || "general"), 40),
    keywords: list(c?.keywords),
    targets: list(c?.targets).slice(0, 8),
    mode: c?.mode === "council" ? "council" : "single",
    ...(Number(c?.maxChars) > 0 ? { maxChars: Number(c.maxChars) } : {}),
  }));
  return { enabled: input.enabled !== false, judge: String(input.judge || "").trim(), categories, multi: cleanMulti(input.multi), inline: cleanInline(input.inline), saver: input.saver === true, smart: input.smart === true };
}

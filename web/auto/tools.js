/** import and export of the configuration as a file */
export function exportFile(cfg) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(cfg, null, 2)], { type: "application/json" }));
  Object.assign(document.createElement("a"), { href: url, download: "uaks-auto.json" }).click();
  URL.revokeObjectURL(url);
}

export async function importFile(file) {
  let cfg;
  try {
    cfg = JSON.parse(await file.text());
  } catch {
    throw new Error("That file is not valid JSON.");
  }
  if (!Array.isArray(cfg?.categories) || cfg.categories.some((c) => !Array.isArray(c?.targets) || !Array.isArray(c?.keywords)))
    throw new Error("That file is not a uaks/auto export.");
  if (cfg.multi && !Array.isArray(cfg.multi.models)) delete cfg.multi;
  return cfg;
}

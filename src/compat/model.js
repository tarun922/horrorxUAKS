/** CLIs often send their own built-in model names; unknown ones go to uaks/auto */
const BUILTIN = /^(claude|gpt|o\d|gemini|codex)[-\w.]*(\[\w+\])?$/i;

export const mapModel = (app, model) => (!app.settings?.fallbackAlias && !app.aliases.has(model) && BUILTIN.test(model || "") ? "uaks/auto" : model);

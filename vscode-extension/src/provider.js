const vscode = require("vscode");
const { isSecretFile, complete } = require("./client");
const { getKey, askForKey } = require("./secrets");

const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

function createProvider(context, status) {
  let warnedAboutKey = false;
  return {
    async provideInlineCompletionItems(document, position, ictx, token) {
      const cfg = vscode.workspace.getConfiguration("uaks");
      if (!cfg.get("enabled", true) || isSecretFile(document.fileName) || ictx.selectedCompletionInfo) return null;
      // typing again cancels this request, so only the last pause reaches the gateway
      await wait(cfg.get("debounceMs", 150));
      if (token.isCancellationRequested) return null;

      const key = await getKey(context);
      if (!key) {
        if (!warnedAboutKey) {
          warnedAboutKey = true;
          askForKey(context);
        }
        return null;
      }
      const before = document.getText(new vscode.Range(new vscode.Position(Math.max(0, position.line - 120), 0), position));
      const after = document.getText(new vscode.Range(position, new vscode.Position(position.line + 40, 0)));
      const ac = new AbortController();
      token.onCancellationRequested(() => ac.abort());
      try {
        const text = await complete({ base: cfg.get("baseUrl"), key, model: cfg.get("model"), prefix: before.slice(-3000), suffix: after.slice(0, 1000), maxTokens: cfg.get("maxTokens", 64), signal: ac.signal });
        status.on();
        return text.trim() ? [new vscode.InlineCompletionItem(text, new vscode.Range(position, position))] : null;
      } catch (e) {
        if (!token.isCancellationRequested) status.problem(e.message);
        return null;
      }
    },
  };
}

module.exports = { createProvider };

const vscode = require("vscode");
const { createProvider } = require("./src/provider");
const { createStatus } = require("./src/status");
const { askForKey } = require("./src/secrets");

function activate(context) {
  const status = createStatus();
  const cfg = () => vscode.workspace.getConfiguration("uaks");
  (cfg().get("enabled", true) ? status.on : status.off)();
  context.subscriptions.push(
    status,
    vscode.languages.registerInlineCompletionItemProvider({ pattern: "**" }, createProvider(context, status)),
    vscode.commands.registerCommand("uaks.setKey", () => askForKey(context)),
    vscode.commands.registerCommand("uaks.toggle", async () => {
      const next = !cfg().get("enabled", true);
      await cfg().update("enabled", next, vscode.ConfigurationTarget.Global);
      (next ? status.on : status.off)();
    })
  );
}

module.exports = { activate, deactivate() {} };

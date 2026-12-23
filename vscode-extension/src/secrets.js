const vscode = require("vscode");

const NAME = "uaks.apiKey";

const getKey = (context) => context.secrets.get(NAME);

async function askForKey(context) {
  const key = await vscode.window.showInputBox({ title: "UAKS client key", prompt: "Create one in the UAKS dashboard under Clients.", password: true, ignoreFocusOut: true });
  if (key) await context.secrets.store(NAME, key.trim());
  return key ? key.trim() : undefined;
}

module.exports = { getKey, askForKey };

const vscode = require("vscode");

/** small indicator in the status bar: on, off, or the last problem */
function createStatus() {
  const item = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 90);
  item.command = "uaks.toggle";
  const show = (text, tip) => ((item.text = text), (item.tooltip = tip), item.show());
  return {
    on: () => show("$(sparkle) UAKS", "UAKS inline suggestions are on. Click to turn off."),
    off: () => show("$(circle-slash) UAKS", "UAKS inline suggestions are off. Click to turn on."),
    problem: (message) => show("$(warning) UAKS", message),
    dispose: () => item.dispose(),
  };
}

module.exports = { createStatus };

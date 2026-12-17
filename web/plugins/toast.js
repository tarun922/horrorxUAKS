import { h, $ } from "../auto/dom.js";

/** message pinned to the screen, so it is seen wherever the page is scrolled */
export function toast(text, kind = "") {
  const t = h("div", { className: `toast ${kind}`, textContent: text });
  $("toasts").append(t);
  setTimeout(() => t.remove(), kind === "bad" ? 9000 : 4000);
}

/** spinner on the button while the work runs; errors become toasts */
export async function busy(button, fn) {
  button.disabled = true;
  button.classList.add("busy");
  try {
    await fn();
  } catch (e) {
    toast(e.message, "bad");
  } finally {
    button.disabled = false;
    button.classList.remove("busy");
  }
}

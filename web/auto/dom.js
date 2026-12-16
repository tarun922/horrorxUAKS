export const $ = (id) => document.getElementById(id);

export function h(tag, props = {}, ...children) {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...children.filter(Boolean));
  return el;
}

export function say(text, kind = "") {
  $("msg").textContent = text;
  $("msg").className = kind;
}

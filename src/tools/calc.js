export function calculate(expression) {
  const s = String(expression);
  if (s.length > 200 || !/^[\d\s+\-*/%().]+$/.test(s)) throw new Error("Only numbers and + - * / % ** ( ) are allowed.");
  return String(Function(`"use strict";return (${s})`)());
}

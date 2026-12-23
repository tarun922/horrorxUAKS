/** a request that makes several model calls must be billed for all of them, not only the last */
export const tokensOf = (r) => r?.out?.usage?.total || 0;

export function sumInto(final, others = []) {
  const extra = others.reduce((n, r) => n + tokensOf(r), 0);
  if (!extra) return final;
  return { ...final, out: { ...final.out, usage: { ...(final.out?.usage || {}), total: tokensOf(final) + extra } } };
}

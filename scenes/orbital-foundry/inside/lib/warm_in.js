const tier = (q) => (q >= 0.99 ? 2 : q >= 0.49 ? 1 : 0);
const big = (src) => /@binding\(\s*10\s*\)/.test(src);

const RULES = [
  ['extra.taa', (q) => tier(q) === 1, (e, src) => e.label === 'extra.acc' && !big(src)],
  ['extra.taa', (q) => tier(q) === 2, (e, src) => e.label === 'extra.acc' && big(src)],
  ['extra.taa', (q) => tier(q) === 0, (e) => e.label === 'lg taa'],
  ['lever.shade', (q) => q <= -0.25 + 1e-3, (e) => e.label === 'lever up'],
];
const srcOf = (C, e) => {
  const i = e.m?.compute ?? e.m?.fragment ?? e.m?.vertex;
  if (i !== undefined) return C.src?.[i] || '';
  const id = /"module":"([^"]+)"/.exec(e.k || '')?.[1];
  return C.mods?.[id] || '';
};
/*                                                                                  */
export function promote(C, plan) {
  const done = [];
  if (!C?.pipes || !plan) return done;
  const spots = [...Object.values(plan.shots || {}), ...(plan.views || [])].filter((s) => s?.per);
  for (const [name, binds, is] of RULES) {
    if (!spots.some((s) => typeof s.per[name] === 'number' && binds(s.per[name]))) continue;
    for (const e of C.pipes)
      if (e.later && is(e, srcOf(C, e))) {
        e.later = false;
        done.push(e.label);
      }
  }
  return done;
}
export async function warm(C) {
  try {
    const { PLAN } = await import('./budget-plan.js');
    const done = promote(C, PLAN);
    (globalThis.__warmIn ||= []).push(...done);
  } catch {}
  return C;
}

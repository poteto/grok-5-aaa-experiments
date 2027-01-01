const CLASP = [-120, -155];
const FACING = [0.898, 0.439];
/*                                                                                           */
export function lockClasp(fit, movers, id, gear, load) {
  try {
    const f = fit.checklist,
      was = gear.parts.checklist;
    if (!f?.fwd || f.clasp || !was || Math.abs(f.fwd[0] - FACING[0]) > 0.05 || Math.abs(f.fwd[2] - FACING[1]) > 0.05)
      return;
    const m = movers.find((m) => m.id === `${id}.gear.${was.bone}`);
    if (!m || m.model !== was.model) return;
    const now = load({ checklist: { ...f, clasp: CLASP } }).parts.checklist;
    const model = { ...now.model };
    Object.defineProperty(model, 'x13clipWas', { value: was.model });
    m.model = model;
  } catch (e) {
    console.warn('gear: lock clasp', e?.message || e);
  }
}
/*                                                                            */
export function asWas(list, fn) {
  const swapped = [];
  for (const m of list || []) {
    const was = [].concat(m?.o?.model ?? m?.model)[0]?.x13clipWas;
    if (was) {
      swapped.push([m, m.model]);
      m.model = was;
    }
  }
  try {
    return fn();
  } finally {
    for (const [m, now] of swapped) m.model = now;
  }
}

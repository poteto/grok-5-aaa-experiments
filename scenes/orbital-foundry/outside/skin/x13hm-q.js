const G = globalThis,
  R = G.__streamReg;
const SHOTS = ['wide', 'lock', 'work', 'close', 'work-2', '*'];
const S = (G.__x13hm ||= { cost: {}, spec: null, h: null });
export const hmOn = !!R && (G.__stream?.version ?? 0) >= 4 && !!G.__budget?.add && G.__cfg?.hullMore !== false;
const B = G.__budget?.hosts?.out || G.__budget;
const sum = (s) => Object.values(S.cost).reduce((a, c) => a + (+(c[s] ?? c['*'] ?? 0) || 0), 0);
const at = (c, q) => {
  if (typeof c === 'function') return +c(q) || 0;
  if (typeof c === 'number') return c * q;
  for (let i = 1; i < c.length; i++)
    if (q <= c[i][0]) {
      const [a, x] = c[i - 1],
        [b, y] = c[i];
      return x + ((y - x) * (q - a)) / (b - a || 1);
    }
  return c[c.length - 1][1];
};
function table(base) {
  const o = {};
  for (const s of SHOTS) {
    const b =
      base == null
        ? 0
        : Array.isArray(base) || typeof base !== 'object'
          ? base
          : (base[s] ?? base['*'] ?? base.default ?? 0);
    o[s] = [0, 0.25, 0.5, 0.75, 1].map((q) => [q, +(at(b, q) + q * sum(s)).toFixed(3)]);
  }
  o.default = o['*'];
  return o;
}
if (hmOn && !S.add) {
  const add = (S.add = B.add);
  B.add = function (c) {
    if (c?.name !== 'stream.relief') return add.call(this, c);
    S.spec = c;
    return (S.h = add.call(this, { ...c, cost: table(c.cost) }));
  };
  (async () => {
    for (let i = 0; i < 1200 && !R.live; i++) await new Promise((r) => setTimeout(r, 50));
    await new Promise((r) => setTimeout(r, 0));
    const L = R.live;
    if (!L?.core?.quality || S.spec || L.list?.some((x) => ('relief' in x ? x.relief : x.spec?.relief))) return;
    B.add({
      name: 'stream.relief',
      kind: 'shading',
      cost: 0,
      weight: 1,
      min: 0,
      max: 1,
      apply(q) {
        L.core.quality({ relief: q, now: true });
      },
    });
  })().catch(() => {});
}
/*                                                                        */
export function hmCost(part, ms) {
  if (!hmOn) return;
  S.cost[part] = ms;
  if (S.spec) S.h?.set?.({ cost: table(S.spec.cost) });
}

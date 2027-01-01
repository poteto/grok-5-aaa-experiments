export const BAND = 0.4;
export function handBack(levels, isBase, lit) {
  if (!levels || !levels.length) return 0;
  let i = levels.findLastIndex((L, k) => k > 0 && !(lit && lit[k]) && (L.mesh === 'base' || (isBase && isBase(k))));
  if (i < 0) i = levels.length - 1;
  const e = levels[i] && levels[i].error;
  return i > 0 && e > 0 && isFinite(e) ? e : 0;
}
export function ease(x, from, to) {
  if (!(x > from)) return 1;
  if (x >= to) return 0;
  const u = (x - from) / (to - from);
  return 1 - u * u * (3 - 2 * u);
}
const bandOf = (o) => {
  const b = o && typeof o === 'object' && o.band > 0 ? o.band : BAND;
  return Math.min(1, b);
};
export function fadeOf(x, end, o) {
  if (o === false) return 1;
  if (o && typeof o === 'object' && (o.from > 0 || o.to > 0)) {
    const to = o.to > 0 ? o.to : end;
    if (!(to > 0)) return 1;
    return ease(x, o.from >= 0 && o.from < to ? o.from : to * (1 - bandOf(o)), to);
  }
  return end > 0 ? ease(x, end * (1 - bandOf(o)), end) : 1;
}
export function fadeFor(x, end, o) {
  if (o === false) return 1;
  return end > 0 ? ease(x, end * (1 - bandOf(o)), end) : 1;
}

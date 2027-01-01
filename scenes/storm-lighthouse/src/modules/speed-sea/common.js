export const ALIAS = { 'mesh-cull': 'cull', 'soft-filter': 'filter', 'surface-fold': 'fold' };

export function offIn(list, name) {
  const has = (k) => (list.has ? list.has(k) : list.includes(k));
  if (has('speed-sea') || has('speed-sea-' + name)) return true;
  const a = ALIAS[name];
  return !!a && (has('speed-ocean') || has('speed-ocean-' + a));
}
export function mountOff(ctx, name) {
  const o = ctx?.options || {};
  if (offIn(String(o.off || '').split(','), name)) return true;
  const E = ctx?.engine?.off;
  if (E && offIn(E, name)) return true;
  const a = ALIAS[name],
    v = o.speedOcean;
  if (
    a &&
    (v === false ||
      v === 'off' ||
      v === 'false' ||
      v === '0' ||
      v === 0 ||
      String(v || '')
        .split(',')
        .includes('-' + a))
  )
    return true;
  return false;
}
export const liveOff = (E, name) => {
  const o = E?.off;
  return !!o && o.size > 0 && offIn(o, name);
};

export function tap(obj, key, make) {
  const had = Object.prototype.hasOwnProperty.call(obj, key),
    prev = obj[key];
  const mine = make(prev);
  obj[key] = mine;
  return () => {
    if (obj[key] !== mine) return;
    if (had) obj[key] = prev;
    else delete obj[key];
  };
}

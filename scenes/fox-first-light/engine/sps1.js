export function sps1(world, o, k) {
  const T = world ? (world.tunables ||= {}) : {};
  const t = o?.tune || {};
  const B = (T.sps1 ||= {
    on: o?.sps1 === false || o?.sps1 === 0 || (t['sps1.on'] !== undefined && !(+t['sps1.on'] > 0)) ? 0 : 1,
  });
  if (B[k] === undefined)
    B[k] = +(t['sps1.' + k] ?? (o?.sps1 && typeof o.sps1 === 'object' ? o.sps1[k] : undefined) ?? 1);
  return () => B.on > 0 && B[k] > 0;
}

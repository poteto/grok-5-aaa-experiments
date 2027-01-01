import edit from '../../teams/camera/edit.js';
const B = edit.reframe?.base || {};
const memo = new WeakMap();
export function reframeShot(S) {
  const off = globalThis.ST?.engine?.off,
    b = B[S.id];
  if (!b || !off || !off.size || !(off.has('reframe') || off.has('reframe-' + S.id))) return S;
  let o = memo.get(S);
  if (!o) memo.set(S, (o = { ...S, ...b }));
  return o;
}

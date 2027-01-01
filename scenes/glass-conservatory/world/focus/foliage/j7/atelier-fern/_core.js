export const tagAt = (age, tag) => Math.min(1, Math.max(0, age)) + 128 + 2 * tag;

export const windClass = (w) => Math.floor(Math.min(1, Math.max(0, w)) * 15.999);
export const windAlong = (w) => {
  const x = Math.min(1, Math.max(0, w)) * 15.999;
  return Math.min(1, Math.max(0, (x - Math.floor(x) - 0.04) / 0.92));
};
export const windW = (cls, along) => (cls + 0.04 + 0.92 * Math.min(1, Math.max(0, along))) / 16;

import '../../../../../fast/assets/bin.js';

export const edited = (p, change) => ({
  ...p,
  ...change,
  perf: undefined,
  atWas: p.atWas || (p.atNew ? undefined : p),
});
export const added = (name, geometry, more = {}) => ({
  name: 'at-' + name,
  mat: 'leaf',
  geometry,
  doubleSided: true,
  gen: 'extra',
  atNew: 1,
  ...more,
});

export function cut(p, drop) {
  const I = p.geometry.index,
    J = new Uint32Array(I.length);
  let n = 0;
  for (let t = 0; t < I.length; t += 3)
    if (!drop[I[t]]) {
      J[n++] = I[t];
      J[n++] = I[t + 1];
      J[n++] = I[t + 2];
    }
  return n === I.length ? p : edited(p, { geometry: { ...p.geometry, index: n ? J.slice(0, n) : new Uint32Array(3) } });
}

export function cutInst(p, gone) {
  const M = p.instances,
    O = new Float32Array(M.length);
  let n = 0;
  for (let i = 0; i < M.length; i += 16)
    if (!gone(M, i)) {
      O.set(M.subarray(i, i + 16), n);
      n += 16;
    }
  if (n === M.length) return p;
  return n
    ? edited(p, { instances: O.slice(0, n) })
    : edited(p, { geometry: { ...p.geometry, index: new Uint32Array(3) } });
}

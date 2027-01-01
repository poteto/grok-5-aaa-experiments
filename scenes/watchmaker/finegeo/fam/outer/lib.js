import {
  TAU,
  D2R,
  clamp,
  mix,
  sstep,
  hash,
  noise,
  T,
  RX,
  RY,
  RZ,
  SC,
  mm,
  I0,
  inv,
  xp,
  sub,
  cross,
  norm,
  scaleOf,
} from '../../core/mesh.js';
export { TAU, D2R, clamp, mix, sstep, hash, noise, T, RX, RY, RZ, SC, mm, I0, inv, xp, sub, cross, norm, scaleOf };
export const ID = {
  plain: 0,
  wood: 1,
  metal: 2,
  knurl: 3,
  flute: 4,
  circ: 5,
  geneva: 6,
  sun: 7,
  felt: 8,
  suede: 9,
  print: 10,
  leather: 11,
  glaze: 12,
  cast: 13,
  stone: 14,
  bristle: 15,
  file: 16,
  pearl: 17,
  weave: 18,
  paper: 19,
  cork: 20,
  rubber: 21,
  thread: 22,
};
export const isMetal = (id) => (id >= 2 && id <= 7) || id === 16 || id === 17 || id === 22;
export const isRadial = (id) => id === 5 || id === 6 || id === 7 || id === 17;
export const deep = (x) => x;
export const DARK = { id: 0, c: [0.012, 0.011, 0.01], ao: 0.3, x: 0.9, pol: 0.3, cav: 0 };
export const range = (n, f) => {
  const o = new Array(n);
  for (let i = 0; i < n; i++) o[i] = f(i);
  return o;
};
export const circle = (r, n = 24, cx = 0, cz = 0) =>
  range(n, (i) => [cx + r * Math.cos((TAU * i) / n), cz + r * Math.sin((TAU * i) / n)]);
export const has = (c, re) => {
  for (let q = c.up; q; q = q.up) if (re.test(q.fn)) return q;
  return null;
};
export const up = (c) => (c.up ? c.up.fn : '');
export function all(c, fn, out = []) {
  for (const k of c.kids || []) {
    if (k.fn === fn) out.push(k);
    else all(k, fn, out);
  }
  return out;
}
export const nth = (c) => (c.up && c.up.kids ? c.up.kids.filter((k) => k.fn === c.fn).indexOf(c) : 0);
export const chain = (...m) => m.reduce(mm);
export const d3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
export const G = { earcut: null };

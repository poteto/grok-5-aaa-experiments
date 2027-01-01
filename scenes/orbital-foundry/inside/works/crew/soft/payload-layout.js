import { SPEC } from './spec.js';
import { hash } from './core.js';
const fw = SPEC.core[0] - 0.05,
  fh = SPEC.core[1] - 0.05,
  fd = SPEC.core[2] - 0.05;
const L = [
  [1, fw * 0.46, fh, [[1, 0.04]]],
  [2, fw * 0.54, fh * 0.6, [[0, 0.02]]],
  [3, fw * 0.54, fh * 0.4, []],
  [
    11,
    fw * 0.6,
    fh * 0.56,
    [
      [0, 0.03],
      [1, 0.02],
    ],
  ],
  [12, fw * 0.4, fh * 0.56, []],
  [
    13,
    fw,
    fh * 0.44,
    [
      [0, -0.06],
      [0, 0.09],
    ],
  ],
  [21, fd / 2, fh, []],
  [24, fd / 2, fh, []],
  [19, fd / 2, fh, []],
  [22, fd / 2, fh, []],
  [31, fw / 2, fd, [[1, 0.05]]],
  [32, fw / 2, fd / 2, []],
  [33, fw / 2, fd / 2, []],
  [41, fw, fd, [[0, 0]], false],
];
/*                                                                                                  */
export function ties(seed, w, d) {
  if (!(w > 0.12 && d > 0.1)) return [];
  const o = [];
  for (const [a, b] of [
    [-1, -1],
    [1, 1],
    [1, -1],
    [-1, 1],
  ]) {
    if (a * b < 0 && a < 0 && hash(seed * 1.7) < 0.5) continue;
    if (!(a < 0 && b > 0) && hash(seed + a * 3 + b) < 0.35 && o.length > 0) continue;
    o.push([a * (w / 2 - 0.03), b * (d / 2 - 0.03)]);
  }
  if (d > 0.3) o.push([-(w / 2 - 0.03), (hash(seed) - 0.5) * 0.04]);
  else if (w > 0.3) o.push([(hash(seed) - 0.5) * 0.04, d / 2 - 0.03]);
  return o.slice(0, 5);
}
export const PIECES = L.map(([seed, w, d, seams, t = true]) => ({
  seed,
  w,
  d,
  seams,
  ties: t ? ties(seed, w, d) : [],
}));
export const pieceIndex = (seed) => PIECES.findIndex((p) => p.seed === seed);

export const SLOT = 400;
export const slotOf = (i) => SLOT + 2 * i;
const f = (v) => (+v).toFixed(5);
const v4 = (a) => `vec4f(${a.map(f).join(', ')})`;
export function layoutWgsl() {
  const rows = [];
  for (const p of PIECES) {
    const s = [0, 1].map((k) => (p.seams[k] ? [p.seams[k][0] ? 1 : 2, p.seams[k][1]] : [0, 0]));
    const t = [0, 1, 2, 3, 4].map((k) => p.ties[k] || [9, 9]);
    rows.push(
      v4([p.w / 2, p.d / 2, p.seed * 0.37, 0]),
      v4([...s[0], ...s[1]]),
      v4([...t[0], ...t[1]]),
      v4([...t[2], ...t[3]]),
      v4([...t[4], 0, 0]),
    );
  }
  return `const pl_lay = array<vec4f, ${rows.length}>(${rows.join(',\n')});\nconst PL_N = ${PIECES.length};`;
}
/*                                                                                             */
export const NF = 6;
export function folds(p) {
  const hw = p.w / 2,
    hd = p.d / 2,
    o = [];
  let n = p.seed * 17.3;
  const R = () => hash((n += 1.618));
  const A = p.ties.length
    ? p.ties.slice()
    : [
        [-hw * 0.8, -hd * 0.8],
        [hw * 0.8, hd * 0.8],
        [hw * 0.8, -hd * 0.8],
      ];
  const add = (a, b, w, s) => {
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      l = Math.hypot(dx, dy);
    if (l > 0.04 && o.length < NF) o.push({ a, d: [dx / l, dy / l], l, w, s });
  };
  const pairs = [];
  for (let i = 0; i < A.length; i++)
    for (let j = i + 1; j < A.length; j++) pairs.push([A[i], A[j], Math.hypot(A[i][0] - A[j][0], A[i][1] - A[j][1])]);
  pairs.sort((x, y) => y[2] - x[2]);
  pairs.slice(0, 2).forEach(([a, b], i) => add(a, b, 0.016 + 0.008 * R(), (i ? -0.8 : 1) * (0.8 + 0.3 * R())));
  for (let i = 0; o.length < NF && i < 20; i++) {
    const a = A[i % A.length];
    const b = [-a[0] * (0.1 + 0.8 * R()) + (R() - 0.5) * hw * 0.8, -a[1] * (0.1 + 0.8 * R()) + (R() - 0.5) * hd * 0.8];
    const t = 0.45 + 0.5 * R();
    add(
      a,
      [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t],
      0.008 + 0.01 * R(),
      (R() < 0.5 ? -1 : 1) * (0.6 + 0.4 * R()),
    );
  }
  return o;
}
export function foldsWgsl() {
  const rows = [];
  for (const p of PIECES) {
    const F = folds(p);
    for (let i = 0; i < NF; i++) {
      const q = F[i];
      rows.push(
        q ? v4([...q.a, ...q.d]) : v4([9, 9, 1, 0]),
        q ? v4([q.l, q.w, q.s, (hash(q.l * 91) - 0.5) * 0.12]) : v4([0.01, 0.01, 0, 0]),
      );
    }
  }
  return `const pl_folds = array<vec4f, ${rows.length}>(${rows.join(',\n')});`;
}
/*                                                                                     */
export function relief(p) {
  return () => 0;
}

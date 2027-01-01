import { Rng, clamp, hash } from '../../corals/util.js';

export const SHADES = [
  [3.0, 0.68, -0.74, 0.24],
  [2.0, 0.6, -0.64, 0.22],
  [1.8, 0.5, -0.76, 0.2],
  [2.5, 0.78, -0.78, 0.18],
  [1.0, 0.86, -0.66, 0.205],
];

export const ACCENTS = [
  [1.0, -0.95, [0.75, -0.35]],
  [0.95, -0.75, [0.6, -0.4]],
  [0.85, -1.1, [0.4, -0.8]],
];

const FORM = {
  branch: [1, 1.0, 1.85],
  hispid: [1, 1.02, 1.8],
  corymb: [1, 0.96, 1.85],
  bush: [1, 1.04, 1.45],
  table: [1, 0.92, 1.6],
  column: [2, 1.02, 1.3],
  massive: [2, 1.06, 1.22],
  crust: [3, 0.88, 1.25],
  shelf: [4, 1.02, 1.35],
  whorl: [4, 1.02, 1.4],
};

export const STAND = {
  cell: 4.0,
  own: 0.45,
  stray: 0.08,
  spread: 1.3,
  du: -0.06,
  dv: 0.08,
  gain: 1.02,
  jit: 0.05,
  ljit: 0.09,
  expoK: 0.25,
  tipC: 0.48,
  accR: 0.82,
  accC: 1.08,
  accent: 0.1,
  accentK: 0.8,
  tipTint: 0.2,
};
const lum = (c) => Math.max(1e-4, 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]);
export const fromU = (u, v, l) => {
  const c = [2 ** u, 1, 2 ** v],
    k = l / lum(c);
  c[0] *= k;
  c[1] *= k;
  c[2] *= k;
  return c;
};
let W = 0;
const C0 = [0, 0, 0];
for (const s of SHADES) {
  W += s[0];
  for (let k = 0; k < 3; k++) C0[k] += s[0] * s[k + 1];
}
for (let k = 0; k < 3; k++) C0[k] /= W;
const pick = (rng) => {
  let r = rng.next() * W;
  for (const s of SHADES) {
    r -= s[0];
    if (r <= 0) return s;
  }
  return SHADES[0];
};

function cellOf(x, z, cell, salt) {
  const fx = x / cell,
    fz = z / cell,
    i = Math.floor(fx),
    j = Math.floor(fz);
  let best = 1e9,
    id = 0;
  for (let a = -1; a <= 1; a++)
    for (let b = -1; b <= 1; b++) {
      const h = hash(i + a, j + b, salt),
        dx = i + a + (h & 1023) / 1023 - fx,
        dz = j + b + ((h >>> 10) & 1023) / 1023 - fz,
        d = dx * dx + dz * dz;
      if (d < best) {
        best = d;
        id = h;
      }
    }
  return id;
}

export function standColour(g, F, opt = {}) {
  const o = { ...STAND, ...opt },
    [grp, fl, ft] = FORM[F.form] || [2, 1, 1.3];
  const x = g('x'),
    z = g('z'),
    rng = new Rng(g('seed') + 5051);
  const stand = new Rng(cellOf(x, z, o.cell, 71));
  const kin = new Rng(hash(cellOf(x, z, o.cell * 0.7, 200 + grp), g('sp') * (grp === 1 ? 0 : 1), 9));
  let A = pick(stand);
  const B = pick(kin);
  let m = o.own;
  if (rng.chance(o.stray)) {
    A = pick(rng);
    m = 0;
  }
  const ch = (k, s) => C0[k - 1] + (A[k] + (B[k] - A[k]) * m - C0[k - 1]) * s;
  let u = ch(1, o.spread) + o.du + rng.gauss() * o.jit,
    v = ch(2, o.spread) + o.dv + rng.gauss() * o.jit;
  const e = ((g('expo') || 0.7) - 0.7) * o.expoK;
  const L = ch(3, o.spread) * fl * o.gain * Math.exp(clamp(rng.gauss() * o.ljit + e, -0.4, 0.4));
  let tu = u * o.tipC,
    tv = v * o.tipC,
    au = u * o.accC,
    av = v * o.accC,
    warm = 0;
  if (grp === 1 && stand.chance(o.tipTint)) {
    tu += 0.05;
    tv += 0.45;
  }
  const ar = new Rng(hash(cellOf(x, z, o.cell * 0.6, 300 + grp), g('sp'), 31));
  if (ar.chance(o.accent)) {
    const [cu, cv, tt] = ar.pick(ACCENTS);
    warm = o.accentK;
    u += (cu + o.du - u) * warm;
    v += (cv + o.dv - v) * warm;
    au = u * 1.15;
    av = v * 1.15;
    tu += (tt[0] - tu) * warm;
    tv += (tt[1] - tv) * warm;
  }
  return { body: fromU(u, v, L), acc: fromU(au, av, L * o.accR), tip: fromU(tu, tv, L * ft), warm };
}

//
import * as V from '../../../world/geo/vast.js';

export const param = (ctx, k, d) => {
  const v = +(ctx?.param?.(k, d) ?? d);
  return Number.isFinite(v) ? v : d;
};
export const dressed = (ctx, T = ctx.terrain) =>
  !!(V.VAST?.on ?? true) && param(ctx, 'dress', 1) > 0 && !!T?.grids?.every((g) => g.vcover);

const NAMES = ['rock', 'scree', 'gravel', 'forest', 'larch', 'stature', 'ava', 'meadow', 'w', 'ledge', 'cav', 'moist'];

//
//
const OVER = new WeakMap();
export const overlayCover = (grids, fn) => {
  if (grids[0]?.vcover) OVER.set(grids[0].vcover, fn);
};

export function coverReader(grids, raw = false) {
  const R = rawReader(grids),
    over = raw ? null : OVER.get(grids[0]?.vcover);
  return over ? over(R) : R;
}
function rawReader(grids) {
  const P = grids.map((g) => g.vcover),
    lim = P.map((p) => p.half - (4 * p.half) / p.n);
  const out = {};
  for (const k of NAMES) out[k] = 0;
  const pick = (x, z) => {
    const m = Math.max(Math.abs(x), Math.abs(z));
    return m < lim[0] ? 0 : m < lim[1] ? 1 : 2;
  };
  const one = (q, x, z) => {
    const p = P[pick(x, z)],
      n = p.n,
      A = q < 4 ? p.A : q < 8 ? p.B : p.C;
    const fx = Math.min(n - 1.001, Math.max(0, (((x + p.half) / p.half) * n) / 2 - 0.5)),
      fz = Math.min(n - 1.001, Math.max(0, (((z + p.half) / p.half) * n) / 2 - 0.5));
    const i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      k = (j * n + i) * 4 + (q & 3),
      k2 = k + n * 4;
    return ((A[k] * (1 - u) + A[k + 4] * u) * (1 - v) + (A[k2] * (1 - u) + A[k2 + 4] * u) * v) / 255;
  };
  //
  const at = (x, z) => {
    const p = P[pick(x, z)],
      n = p.n;
    const fx = Math.min(n - 1.001, Math.max(0, (((x + p.half) / p.half) * n) / 2 - 0.5)),
      fz = Math.min(n - 1.001, Math.max(0, (((z + p.half) / p.half) * n) / 2 - 0.5));
    const i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      k = (j * n + i) * 4,
      k2 = k + n * 4;
    const a = ((1 - u) * (1 - v)) / 255,
      b = (u * (1 - v)) / 255,
      c = ((1 - u) * v) / 255,
      d = (u * v) / 255;
    for (let l = 0; l < 3; l++) {
      const A = l === 0 ? p.A : l === 1 ? p.B : p.C;
      for (let q = 0; q < 4; q++)
        out[NAMES[l * 4 + q]] = A[k + q] * a + A[k + 4 + q] * b + A[k2 + q] * c + A[k2 + 4 + q] * d;
    }
    out.stature *= 1.25;
    out.cav = out.cav * 2 - 1;
    return out;
  };
  return {
    at,
    w: (x, z) => one(8, x, z),
    forest: (x, z) => one(3, x, z),
    one: (name, x, z) => one(NAMES.indexOf(name), x, z),
  };
}

//
export const HANDOVER = [3000, 4300];

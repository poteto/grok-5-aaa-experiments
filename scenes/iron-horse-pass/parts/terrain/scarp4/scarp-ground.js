//
//
//
//
//
import * as L from '../../../layout.js';
import * as V from '../../../world/geo/vast.js';
import * as alt from './scarp-alt-ground.js';
import * as join from './mix-join-ground.js';
const LAYERS = [alt, join];
const stash = new Map();

function ctxOf(gi, H, H0, I, n, half) {
  const cell = (2 * half) / n,
    X = (i) => -half + (i + 0.5) * cell,
    ix = (v) => Math.min(n - 1, Math.max(0, Math.floor((v + half) / cell)));
  const st = gi === 0 ? 8 : 2,
    m = Math.ceil(n / st) + 1;
  let TS = null,
    TL = null;
  const track = (x, z) => {
    if (!TS) {
      TS = new Float32Array(m * m);
      TL = new Float32Array(m * m);
      for (let j = 0; j < m; j++)
        for (let i = 0; i < m; i++) {
          const q = L.trackProject(X(i * st), X(j * st));
          TS[j * m + i] = q[0];
          TL[j * m + i] = q[1];
        }
    }
    const fx = Math.min(m - 1.001, Math.max(0, ((x + half) / cell - 0.5) / st)),
      fz = Math.min(m - 1.001, Math.max(0, ((z + half) / cell - 0.5) / st));
    const i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      k = j * m + i,
      b = (A) => (A[k] * (1 - u) + A[k + 1] * u) * (1 - v) + (A[k + m] * (1 - u) + A[k + m + 1] * u) * v;
    return [b(TS), b(TL)];
  };
  return {
    gi,
    n,
    half,
    cell,
    H,
    H0,
    I,
    L,
    V,
    track,
    at: (x, z, A = H0) => A[ix(z) * n + ix(x)],
    each: (x0, x1, z0, z1, fn) => {
      if (x1 < -half || x0 > half || z1 < -half || z0 > half) return;
      for (let j = ix(z0), j1 = ix(z1); j <= j1; j++)
        for (let i = ix(x0), i1 = ix(x1); i <= i1; i++) fn(j * n + i, X(i), X(j));
    },
  };
}
export function shapeDeep(gi, H, n, half) {
  if (gi > 1) return;
  const G = ctxOf(gi, H, H.slice(), null, n, half);
  stash.set(gi, G);
  for (const l of LAYERS) l.shape?.(G);
}
export function coverDeep(gi, H, I, n, half) {
  const G = stash.get(gi);
  if (!G) return;
  stash.delete(gi);
  G.I = I;
  G.H = H;
  for (const l of LAYERS) l.cover?.(G);
}

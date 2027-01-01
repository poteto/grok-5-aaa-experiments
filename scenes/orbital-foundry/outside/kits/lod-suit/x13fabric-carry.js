import { trimPlan, trimMesh, TRIM } from './x13fabric-trim.js';
import { rng } from './cloth.js';

function capFold(side, who) {
  const R = rng((3 + side * 11 + who * 29) * 7 + 1),
    jit = (a) => (R() - 0.5) * 2 * a,
    hero = !side && who === 1;
  for (let i = 0; i < (side ? 8 : 4) + (hero ? 18 : 20); i++) R();
  return [
    [0.32, -0.036],
    [0.25, -0.024],
    [0.18, -0.01],
    [0.12, -0.002],
    [0.07, 0.014],
    [0.03, 0.036],
  ].map(([u, v]) => [(side ? -1 : 1) * (u + jit(hero ? 0 : 0.006)), v + jit(hero ? 0 : 0.003)]);
}
export const REC = 10;
const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const cache = new Map();
/*                                                                                                     */
export const trimOn = (T, shot) =>
  shot !== 'lock' && shot !== 'wide' && !!T.R?.H && (T.R.legs ? T.R.slot >= 0 : T.R.sleeve || T.spec.kind === 'brief');
export function trimFor(T, shot, sample, blur) {
  const R = T.R,
    sp = T.spec,
    kind = sp.kind,
    C = T.C,
    cov = sp.cover?.u;
  const seen = (u) => (cov ? cov[Math.floor(((((u / C) % 1) + 1) % 1) * cov.length) % cov.length] : 1);
  let face;
  if (kind === 'leg' && cov) {
    let sx = 0,
      sy = 0;
    cov.forEach((w, i) => {
      const a = ((i + 0.5) / cov.length) * Math.PI * 2,
        k = Math.max(0, w - 0.5);
      sx += Math.cos(a) * k;
      sy += Math.sin(a) * k;
    });
    if (Math.hypot(sx, sy) > 0.5) {
      const x = (Math.atan2(sy, sx) / (Math.PI * 2)) * C * (sp.side ? -1 : 1);
      face = [0.08, -0.1, 0.24, -0.26].reduce((b, c) => (Math.abs(c - x) < Math.abs(b - x) ? c : b));
    }
  }
  const key = [kind, sp.side, sp.who, C, face].join('/');
  let out = cache.get(key);
  if (!out || out.R !== R) {
    const plan =
      kind === 'arm'
        ? trimPlan('arm', R.slot & 1, R.slot >> 1, R.rect[2], {
            fold: capFold(R.slot & 1, R.slot >> 1),
            patch:
              globalThis.__denseSuitMaps?.args?.get(R.slot)?.[2]?.patches?.[0]?.rect ||
              (R.slot & 1 ? [0.42 - 0.043, 0.01, 0.42 + 0.043, 0.11] : [0.092, 0.024, 0.188, 0.096]),
          })
        : trimPlan(kind, sp.side, sp.who, C, { b0: sp.seams?.[0], b1: sp.seams?.[1], hem: sp.lay?.leg?.hem, face });
    const g0 = sample(R, R.H);
    const soft = sample(R, blur(R.H, R.w, R.h, 0.008 / R.dx, 0.008 / R.dy));
    const ground = (u, v) => {
      const a = g0(u, v),
        b = soft(u, v);
      return Math.max(a, b) * 0.8 + a * 0.2;
    };
    out = { R, ...trimMesh(plan, C, ground, { step: kind === 'arm' ? 0.004 : TRIM.step }) };
    cache.set(key, out);
  }
  let I = out.I;
  if (kind === 'leg' && cov) {
    const keep = [],
      V = out.V,
      lo = Math.min(...cov) + 0.01;
    const vis = (k) => {
      const u = V[k * 10];
      return seen(u) > lo || seen(u + C / 16) > lo || seen(u - C / 16) > lo;
    };
    for (let t = 0; t < I.length; t += 3)
      if (vis(I[t]) || vis(I[t + 1]) || vis(I[t + 2])) keep.push(I[t], I[t + 1], I[t + 2]);
    if (keep.length) I = Uint32Array.from(keep);
  }
  return { ...out, I, n: out.V.length / 10, tris: I.length / 3 };
}
/*                                                             */
export function bindTrim(T, X, K) {
  const { SU, SF, af, au, h, owner, restP, sampleRest, rowAt, half2, oct, G } = K,
    R = T.R,
    C = T.C,
    V = X.V;
  const tmp = { P: restP, N: [0, 0, 0] },
    N = [0, 0, 0],
    Tu = [0, 0, 0],
    Tv = [0, 0, 0];
  for (let k = 0; k < X.n; k++) {
    const p = k * 10,
      un = (((V[p] / C) % 1) + 1) % 1,
      v = clamp(V[p + 1], T.S[0], T.S[T.rows - 1]);
    const x = un * T.cols,
      c = Math.min(T.cols - 1, Math.floor(x)),
      fu = x - c,
      j = rowAt(T.S, v),
      fv = clamp((v - T.S[j]) / (T.S[j + 1] - T.S[j]));
    const o = X.tab + k * REC;
    SU[o] = c | (j << 16);
    SF[o + 1] = fu;
    SF[o + 2] = fv;
    SF[o + 3] = V[p + 2];
    SU[o + 4] = half2(V[p + 3], V[p + 4]);
    SU[o + 5] = half2(V[p + 5], V[p + 6]);
    SU[o + 6] = V[p + 7];
    SF[o + 7] = (v - R.rect[1]) / R.dy - 0.5;
    const S = T.S,
      d = S[j + 1] - S[j],
      x0 = j > 0 ? S[j - 1] : S[j],
      x3 = j + 2 < T.rows ? S[j + 2] : S[j + 1];
    SU[o + 8] = half2(d / Math.max(S[j + 1] - x0, 1e-9), d / Math.max(x3 - S[j], 1e-9));
    SF[o + 9] = d;
    const q = X.v + k,
      src = T.hi[j * T.cols + c] * 8;
    sampleRest(T, G, j, fv, c, fu, tmp, q);
    const nl = Math.hypot(tmp.N[0], tmp.N[1], tmp.N[2]) || 1;
    for (let a = 0; a < 3; a++) {
      N[a] = tmp.N[a] / nl;
      restP[q * 3 + a] += N[a] * V[p + 2];
    }
    const g00 = T.gi[j * T.cols + c] * 3,
      g10 = T.gi[j * T.cols + ((c + 1) % T.cols)] * 3,
      g01 = T.gi[(j + 1) * T.cols + c] * 3;
    for (let a = 0; a < 3; a++) {
      Tu[a] = G.rest[g10 + a] - G.rest[g00 + a];
      Tv[a] = G.rest[g01 + a] - G.rest[g00 + a];
    }
    for (const W of [Tu, Tv]) {
      const d = W[0] * N[0] + W[1] * N[1] + W[2] * N[2];
      for (let a = 0; a < 3; a++) W[a] -= N[a] * d;
      const l = Math.hypot(W[0], W[1], W[2]) || 1;
      for (let a = 0; a < 3; a++) W[a] /= l;
    }
    for (let a = 0; a < 3; a++) tmp.N[a] = Tu[a] * V[p + 3] + Tv[a] * V[p + 4] + N[a] * V[p + 5];
    af[q * 8] = V[p + 8];
    af[q * 8 + 1] = V[p + 9];
    af[q * 8 + 2] = h.af[src + 2];
    au[q * 8 + 3] = au[q * 8 + 7] = oct(tmp.N[0], tmp.N[1], tmp.N[2]);
    au[q * 8 + 5] = h.au[src + 5];
    au[q * 8 + 6] = h.au[src + 6];
    owner[q] = T.rowPart[j];
  }
  const I = new Uint32Array(X.I.length);
  for (let t = 0; t < I.length; t += 3) {
    I[t] = X.v + X.I[t];
    I[t + 1] = X.v + X.I[t + (T.wind > 0 ? 1 : 2)];
    I[t + 2] = X.v + X.I[t + (T.wind > 0 ? 2 : 1)];
  }
  X.idx = I;
}
/*leanmem*/ (globalThis.__leanMem ||= []).push([
  'trim',
  () => {
    cache.clear();
  },
]);

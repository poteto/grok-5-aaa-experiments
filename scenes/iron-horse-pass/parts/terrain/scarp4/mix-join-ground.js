//
//
//
import { clamp, mix, sstep as ss } from '../range/rutil.js';
import { WALLS } from '../flint-gorge-frame.js';
import { JWALLS, jframe } from './mix-join-plan.js';
import { CUTS } from './mix-join-cuts.js';
import { deepOn } from './scarp-alt-ground.js';
import { riverAt } from './mix-drop-fit.js';

//
const X0 = -50,
  Z0 = 4,
  NX = 180,
  NZ = 146;
let MAP = null;
function build() {
  if (MAP) return MAP;
  const Y = new Float32Array(NX * NZ).fill(1e9),
    K = new Float32Array(NX * NZ),
    best = new Float32Array(NX * NZ).fill(1e9);
  for (const W of JWALLS) {
    const C = CUTS[W.name];
    if (!C) continue;
    const F = jframe(W, 0.5),
      n = C.length / 3;
    for (let i = 0; i < F.n; i++) {
      const s = Math.min(n - 1, i * 0.5),
        c = Math.min(n - 2, s | 0),
        t = s - c,
        g = (q) => mix(C[c * 3 + q], C[c * 3 + 3 + q], t);
      const d0 = g(0),
        top = g(1),
        fl = g(2),
        end = Math.min(s, n - 1 - s),
        ek = W.up ? ss(0, 3, end) : ss(1, 6, end);
      if (ek <= 0) continue;
      const far = W.up === 'east' ? mix(34, 14, ss(n - 16, n - 8, s)) : 34;
      for (let d = d0 - 3; d < d0 + far; d += 0.5) {
        const x = F.X[i] + F.NX[i] * d,
          z = F.Z[i] + F.NZ[i] * d,
          a = Math.round(x - X0),
          b = Math.round(z - Z0);
        if (a < 0 || b < 0 || a >= NX || b >= NZ) continue;
        const k = b * NX + a,
          o = d - d0;
        const y = Math.max(fl, top - Math.max(0, o + 1) * 9);
        const w = ek * ss(-2.5, -0.5, o) * (1 - ss(d0 + far - 6, d0 + far, d));
        if (Math.abs(o) < best[k] || w > K[k] + 0.5) {
          best[k] = Math.min(best[k], Math.abs(o));
          Y[k] = y;
          K[k] = w;
        }
      }
    }
  }
  //
  for (let b = 1; b < NZ - 1; b++)
    for (let a = 1; a < NX - 1; a++) {
      const k = b * NX + a;
      if (Y[k] < 1e8) continue;
      for (const q of [k - 1, k + 1, k - NX, k + NX])
        if (Y[q] < 1e8 && best[q] < 1e8) {
          Y[k] = Y[q];
          K[k] = K[q];
          break;
        }
    }
  return (MAP = { Y, K });
}
const out = { y: 0, k: 0 };
/*                                                                                              */
export function cutOf(x, z) {
  out.k = 0;
  const a = Math.round(x - X0),
    b = Math.round(z - Z0);
  if (a < 0 || b < 0 || a >= NX || b >= NZ) return out;
  const M = build(),
    k = b * NX + a;
  out.y = M.Y[k];
  out.k = M.K[k];
  return out;
}

export function shape(G) {
  if (!deepOn || G.gi !== 0) return;
  const { H } = G;
  G.each(X0, X0 + NX - 1, Z0, Z0 + NZ - 1, (k, x, z) => {
    const c = cutOf(x, z);
    if (c.k <= 0 || H[k] <= c.y) return;
    const r = riverAt(x, z),
      keep = (x < 10 ? ss(17, 20, z) : ss(10, 14, z)) * ss(-1, 2, r.e);
    H[k] = mix(H[k], c.y, c.k * keep);
  });
}

/*                                                     */
export function cover(G) {
  const { H, I, n, cell } = G;
  if (!deepOn || G.gi !== 0 || !I?.vrock) return;
  const st = Math.max(1, Math.round(1.5 / cell));
  G.each(X0, X0 + NX - 1, Z0, Z0 + NZ - 1, (k, x, z) => {
    let near = 0;
    for (const [a, b] of [
      [0, 0],
      [4, 0],
      [-4, 0],
      [0, 4],
      [0, -4],
    ])
      near = Math.max(near, cutOf(x + a, z + b).k);
    if (near <= 0.05) return;
    const sl = Math.hypot(H[k + st] - H[k - st], H[k + st * n] - H[k - st * n]) / (2 * st * cell),
      r = ss(0.8, 1.4, sl) * ss(0.05, 0.5, near);
    if (r <= 0) return;
    I.vrock[k] = Math.max(I.vrock[k], r);
    if (I.vscree) I.vscree[k] *= 1 - r;
    if (I.vfor) I.vfor[k] *= 1 - r;
    for (const f of ['vmead', 'vledge']) if (I[f]) I[f][k] *= 1 - r;
    if (I.vw) I.vw[k] = Math.max(I.vw[k], r);
  });
}

/*                                                                                */
export function trimJoin(f) {
  if (!deepOn || !f) return f;
  for (let j = 0; j < f.nz; j++)
    for (let i = 0; i < f.nx; i++) {
      const k = j * f.nx + i;
      if (!f.m[k * 2]) continue;
      const c = cutOf(f.x0 + i, f.z0 + j);
      if (c.k > 0.5 && c.y < f.y[k] - 1.5) {
        if (c.y < f.y[k] - 6) f.m[k * 2] = 0;
        else f.y[k] = c.y;
      }
    }
  const S = [];
  for (let i = 0; i < f.ns; i++) {
    const o = i * 8,
      c = cutOf(f.stones[o], f.stones[o + 2]);
    if (!(c.k > 0.3 && c.y < f.stones[o + 1] - 1)) for (let q = 0; q < 8; q++) S.push(f.stones[o + q]);
  }
  f.stones = Float32Array.from(S);
  f.ns = S.length / 8;
  return f;
}
export function trimJoinCrags(C) {
  if (!deepOn || !C) return C;
  return C.map((c) => {
    if (c.join) return c;
    //
    let span = c.span;
    const X = C.find((q) => q.join && JWALLS.find((w) => w.name === q.name)?.up === c.name);
    if (X) {
      const W = JWALLS.find((w) => w.name === X.name),
        U = WALLS.find((w) => w.name === c.name);
      span = c.span.slice();
      for (let i = 1; i < X.n - 1; i++) {
        const k = (i + W.s0) * 2;
        span[k] = Math.max(span[k], W.y0 + X.top[i] - 0.75 - U.y0);
      }
    }
    const fs = c.fs,
      fans = c.fans.slice();
    for (let f = 0; f < c.nf; f++) {
      const [fx, fz, fc] = c.fo[f],
        o = f * fs * fs * 2;
      for (let j = 0; j < fs; j++)
        for (let i = 0; i < fs; i++) {
          const k = o + j * fs + i,
            q = cutOf(fx + i * fc, fz + j * fc);
          if (q.k > 0.2 && q.y < fans[k] + 2) {
            fans[k + fs * fs] = 0;
            fans[k] = Math.min(fans[k], q.y - 0.5);
          }
        }
    }
    const S = [];
    for (let i = 0; i < c.ns; i++) {
      const o = i * 8,
        q = cutOf(c.stones[o], c.stones[o + 2]);
      if (!(q.k > 0.2 && q.y < c.stones[o + 1] + 2)) for (let m = 0; m < 8; m++) S.push(c.stones[o + m]);
    }
    return { ...c, span, fans, stones: Float32Array.from(S), ns: S.length / 8 };
  });
}

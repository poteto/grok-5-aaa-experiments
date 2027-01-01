//
import { moveAt, hasField } from '../../core/eng/open-spread-cull.js';
import * as SHOTS from '../../shots.js';
import * as OPEN from '../../vista/open-cam.js';
import { camera } from './vista.js';
import { clamp } from './snoise.js';

export const woodOn = (ctx) =>
  hasField() && !ctx.baking && !!ctx.device && ctx.quality !== 'ref' && !ctx.engine?.isolate;

const NOMINAL = {}; //
//
export function playedViews(per = 3) {
  const out = [];
  (SHOTS.FILM_SHOTS || []).forEach((S, i) => {
    for (let k = 0; k < per; k++) {
      const t = S.t0 + 0.05 + ((S.t1 - S.t0 - 0.1) * k) / (per - 1);
      try {
        let c = SHOTS.filmCamera(t, NOMINAL);
        if (OPEN.played) c = OPEN.played(t, c, t);
        if (c?.position && c.target)
          out.push(
            camera({
              i,
              t,
              t0: S.t0,
              t1: S.t1,
              p: Array.from(c.position),
              q: Array.from(c.target),
              fov: c.fovY || S.fov || 40,
            }),
          );
      } catch {}
    }
  });
  return out;
}
export const inFrame = (c, x, y, z, m = 0, pad = 0.1) => {
  const a = x - c.p[0],
    b = y - c.p[1],
    d = z - c.p[2],
    w = a * c.f[0] + b * c.f[1] + d * c.f[2];
  if (w < 1) return 0;
  if (Math.abs(a * c.r[0] + d * c.r[2]) > w * c.tw * (1 + pad) + m) return 0;
  if (Math.abs(a * c.u[0] + b * c.u[1] + d * c.u[2]) > w * c.th * (1 + pad) + m) return 0;
  return w;
};

//
export function woodField(ctx, views, G, half = 2400, C = 40) {
  const n = Math.round((2 * half) / C),
    N1 = n + 1,
    M = new Float32Array(N1 * N1 * 4);
  for (let j = 0; j <= n; j++)
    for (let i = 0; i <= n; i++) {
      const x = i * C - half,
        z = j * C - half,
        y = G(x, z),
        o = moveAt(x, y, z),
        k = (j * N1 + i) * 4;
      M[k] = o[0];
      M[k + 1] = o[1];
      M[k + 2] = o[2];
      M[k + 3] = y;
    }
  const off = (x, z, r = [0, 0, 0]) => {
    const fx = clamp((x + half) / C, 0, n - 1e-3),
      fz = clamp((z + half) / C, 0, n - 1e-3),
      i = fx | 0,
      j = fz | 0,
      u = fx - i,
      v = fz - j,
      k = (j * N1 + i) * 4,
      l = k + N1 * 4;
    for (let a = 0; a < 3; a++)
      r[a] = (M[k + a] * (1 - u) + M[k + 4 + a] * u) * (1 - v) + (M[l + a] * (1 - u) + M[l + 4 + a] * u) * v;
    return r;
  };
  const cell = (x, z) => {
    const i = Math.floor((x + half) / C),
      j = Math.floor((z + half) / C);
    return i < 0 || j < 0 || i >= n || j >= n ? -1 : j * n + i;
  };
  const K = n * n,
    grow = new Float32Array(K),
    P = new Float32Array(K * 3),
    px = new Float32Array(K),
    bits = new Uint16Array(K),
    near = new Float32Array(K).fill(1e9);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i,
        a = (j * N1 + i) * 4,
        b = a + 4,
        c = a + N1 * 4,
        d = c + 4;
      const ux = C + (M[b] + M[d] - M[a] - M[c]) / 2,
        uz = (M[b + 2] + M[d + 2] - M[a + 2] - M[c + 2]) / 2;
      const vx = (M[c] + M[d] - M[a] - M[b]) / 2,
        vz = C + (M[c + 2] + M[d + 2] - M[a + 2] - M[b + 2]) / 2;
      grow[k] = clamp((ux * vz - uz * vx) / (C * C), 0.5, 4);
      const x = (i + 0.5) * C - half,
        z = (j + 0.5) * C - half,
        o = off(x, z);
      P[k * 3] = x + o[0];
      P[k * 3 + 1] = G(x, z) + o[1];
      P[k * 3 + 2] = z + o[2];
    }
  //
  const NB = 160,
    D = new Float32Array(K),
    A = new Float32Array(K),
    hor = new Float32Array(NB);
  for (const v of views) {
    const list = [],
      span = Math.atan(v.tw) + 0.25;
    for (let k = 0; k < K; k++) {
      const dx = P[k * 3] - v.p[0],
        dz = P[k * 3 + 2] - v.p[2];
      let a = Math.atan2(dz, dx) - v.az;
      a -= 6.283185 * Math.round(a / 6.283185);
      if (Math.abs(a) > span) continue;
      D[k] = Math.max(1, Math.hypot(dx, dz));
      A[k] = ((a + span) / (2 * span)) * NB;
      list.push(k);
    }
    list.sort((p, q) => D[p] - D[q] || p - q);
    hor.fill(-9);
    for (const k of list) {
      const d = D[k],
        y = P[k * 3 + 1] - v.p[1],
        b = Math.min(NB - 1, A[k] | 0),
        w = Math.min(30, ((C * 0.6) / d / (2 * span)) * NB);
      let lo = 9;
      for (let q = Math.max(0, Math.floor(b - w)); q <= Math.min(NB - 1, b + w); q++) lo = Math.min(lo, hor[q]);
      if ((y + 22) / d > lo - 0.01 && inFrame(v, P[k * 3], P[k * 3 + 1] + 10, P[k * 3 + 2], C, 0.08)) {
        bits[k] |= 1 << v.i;
        px[k] = Math.max(px[k], 540 / (d * v.th));
        near[k] = Math.min(near[k], d);
      }
      const occ = (y - 6) / d;
      for (let q = Math.max(0, Math.round(b - w * 0.8)); q <= Math.min(NB - 1, b + w * 0.8); q++)
        if (occ > hor[q]) hor[q] = occ;
    }
  }
  return {
    n,
    C,
    half,
    K,
    grow,
    P,
    px,
    bits,
    near,
    off,
    cell,
    cx: (k) => ((k % n) + 0.5) * C - half,
    cz: (k) => (((k / n) | 0) + 0.5) * C - half,
  };
}

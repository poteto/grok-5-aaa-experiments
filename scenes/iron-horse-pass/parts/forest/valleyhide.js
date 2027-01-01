/*bk:*/ import * as __bk from '../../core/eng/brisk-forest-kept.js';
/*kb*/ //
//
import { param, dressed } from '../terrain/dress/cover.js';

//
function floorGrid(T, n, half, allow) {
  const g = new Float32Array(n * n),
    o = new Float32Array(n * n),
    c = (2 * half) / n;
  const src = T.grids.find((q) => q.half >= half) || T.grids.at(-1),
    sc = (2 * src.half) / src.n,
    f = Math.max(1, Math.round(c / sc)),
    sn = src.n;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const i0 = Math.floor((-half + i * c + src.half) / sc),
        j0 = Math.floor((-half + j * c + src.half) / sc);
      let m = 1e9;
      for (let b = 0; b <= f; b++) {
        const r = Math.min(sn - 1, Math.max(0, j0 + b)) * sn;
        for (let a = 0; a <= f; a++) {
          const k = r + Math.min(sn - 1, Math.max(0, i0 + a)),
            v = src.heights[k];
          if (v < m) m = v;
          if (src.baseH && src.baseH[k] < m) m = src.baseH[k];
        }
      }
      g[j * n + i] = m;
    }
  //
  const e = Math.max(1, Math.round(8 / c));
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      let lo = 1e9,
        hi = -1e9;
      for (let b = -e; b <= e; b += e)
        for (let a = -e; a <= e; a += e) {
          const v = g[Math.min(n - 1, Math.max(0, j + b)) * n + Math.min(n - 1, Math.max(0, i + a))];
          if (v < lo) lo = v;
          if (v > hi) hi = v;
        }
      const x = -half + (i + 0.5) * c,
        z = -half + (j + 0.5) * c,
        v = g[j * n + i];
      o[j * n + i] = v - 2 - Math.min(allow(x, z), 0.8 * (hi - lo));
    }
  return { d: o, n, half, c };
}

//
export async function landHidden(ctx, F, stride = 24, ri = 6) {
  const T = ctx.terrain;
  if (ctx.quality === 'ref' || globalThis.__hiddenProbe || !dressed(ctx) || !param(ctx, 'df_hide', 1)) return null;
  let S = null;
  try {
    S = await import('../../shots.js');
  } catch {
    return null;
  }
  if (!Array.isArray(S.FILM_SHOTS) || typeof S.filmCamera !== 'function') return null;
  const t0 = performance.now(),
    N = (F.length / stride) | 0;
  const cut = param(ctx, 'df_hidecut', 1),
    allow = (x, z) => cut * (Math.hypot(x, z) < 500 ? 10 : 15);
  /*bk:*/ const { cells, total } = __bk.call(
    'hidden',
    () => {
      /*kb*/ const fine = floorGrid(T, 256, 256, allow),
        wide = floorGrid(T, 512, 2048, allow);
      const at = (x, z) => {
        const G = Math.abs(x) < 254 && Math.abs(z) < 254 ? fine : wide;
        const i = ((x + G.half) / G.c) | 0,
          j = ((z + G.half) / G.c) | 0;
        return G.d[j * G.n + i];
      };
      const NB = 720,
        R0 = 6,
        STEP = 1.05,
        NR = Math.ceil(Math.log(2600 / R0) / Math.log(STEP)),
        LR = Math.log(STEP);
      const rad = Float32Array.from({ length: NR }, (_, k) => R0 * Math.pow(STEP, k));
      const hor = new Float32Array(NB * NR),
        done = new Uint8Array(NB);
      const cs = Float32Array.from({ length: NB }, (_, b) => Math.cos(((b + 0.5) / NB) * 6.283185 - Math.PI)),
        sn = Float32Array.from({ length: NB }, (_, b) => Math.sin(((b + 0.5) / NB) * 6.283185 - Math.PI));
      const sweep = (e, b) => {
        done[b] = 1;
        let m = -1e9;
        const o = b * NR;
        for (let k = 0; k < NR; k++) {
          hor[o + k] = m;
          const r = rad[k],
            x = e[0] + cs[b] * r,
            z = e[2] + sn[b] * r;
          if (Math.abs(x) > 2040 || Math.abs(z) > 2040) continue;
          const s = (at(x, z) - e[1]) / r;
          if (s > m) m = s;
        }
      };
      //
      const test = (e, mask, slack) => {
        done.fill(0);
        const E = [e[0], e[1] + slack, e[2]];
        for (let i = 0; i < N; i++) {
          if (!mask[i]) continue;
          const o = i * stride,
            dx = F[o] - E[0],
            dz = F[o + 2] - E[2],
            d = Math.hypot(dx, dz),
            r = F[o + ri] * 1.4 + 1.5 + slack,
            top = F[o + 1] + F[o + 3] * 1.1 + 1.5 - E[1];
          const near = d - r;
          if (near < 20 || d > 2500) {
            mask[i] = 0;
            continue;
          }
          const k = Math.floor(Math.log(near / R0) / LR),
            s = top / (top > 0 ? near : d + r);
          const a = ((Math.atan2(dz, dx) + Math.PI) / 6.283185) * NB,
            w = (Math.asin(Math.min(1, r / d)) / 6.283185) * NB + 1;
          for (let q = Math.floor(a - w); q <= Math.floor(a + w); q++) {
            const b = (q + NB) % NB;
            if (!done[b]) sweep(E, b);
            if (hor[b * NR + k] < s) {
              mask[i] = 0;
              break;
            }
          }
        }
      };
      const cells = [];
      let total = 0;
      for (const sh of S.FILM_SHOTS) {
        const c0 = cells.length;
        let gap = false;
        const len = sh.t1 - sh.t0,
          pts = [];
        const m = Math.ceil(len / 0.25);
        for (let k = 0; k <= m; k++) pts.push(Array.from(S.filmCamera(sh.t0 + 0.01 + ((len - 0.02) * k) / m).position));
        //
        let a = 0;
        while (a < m) {
          let b = a + 1;
          const dist = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
          while (b < m && dist(pts[a], pts[b + 1]) < 24) b++;
          const P = pts[a],
            Q = pts[b],
            L = dist(P, Q),
            mask = new Uint8Array(N).fill(1);
          test(P, mask, 1.5);
          if (L > 1) test(Q, mask, 1.5);
          if (L > 10) test(pts[(a + b) >> 1], mask, 1.5);
          let cnt = 0;
          for (let i = 0; i < N; i++) cnt += mask[i];
          if (cnt) {
            cells.push({ P, Q, mask });
            total += cnt;
          } else gap = true;
          a = b;
        }
        //
        if (sh.t0 >= 15.9 && !gap && cells.length - c0 > 1) {
          const M = cells[c0].mask;
          for (let c = c0 + 1; c < cells.length; c++) for (let i = 0; i < N; i++) M[i] &= cells[c].mask[i];
          for (let c = c0; c < cells.length; c++) cells[c].mask = M;
        }
      }
      /*bk:*/
      return { cells, total };
    },
    [F, stride, ri, cut],
  );
  /*kb*/ if (ctx.treeStats)
    ctx.treeStats.landHidden = { cells: cells.length, hidden: total, ms: Math.round(performance.now() - t0) };
  if (!cells.length) return null;
  const api = {
    cells: cells.length,
    cell: -1,
    on: true,
    at(fr) {
      api.cell = -1;
      if (!api.on || ctx.engine?.mode === 1) return null;
      const p = fr.camPos;
      let best = 2.5;
      for (let k = 0; k < cells.length; k++) {
        const { P, Q } = cells[k],
          dx = Q[0] - P[0],
          dy = Q[1] - P[1],
          dz = Q[2] - P[2],
          L = dx * dx + dy * dy + dz * dz;
        const u =
          L > 1e-6 ? Math.min(1, Math.max(0, ((p[0] - P[0]) * dx + (p[1] - P[1]) * dy + (p[2] - P[2]) * dz) / L)) : 0;
        const d = Math.hypot(p[0] - P[0] - dx * u, p[1] - P[1] - dy * u, p[2] - P[2] - dz * u);
        if (d < best) {
          best = d;
          api.cell = k;
        }
      }
      return api.cell < 0 ? null : cells[api.cell].mask;
    },
  };
  if (ctx.treeStats) ctx.treeStats.landHide = api;
  return api;
}

import { FIELD as owField } from '../eng/open-knobs.js';
//
import { visible } from './occl.js';

export async function filmViews(shotAt, step = 0.4, H = 1080) {
  const M = await import('../../shots.js').catch(() => import('../../vista/slots.js')).catch(() => null);
  if (!M?.FILM_SHOTS || !M.filmCamera) return [];
  const out = [],
    { played } = await import('../../vista/open-cam.js'),
    ow = owField.K?.on > 0.5 ? 1.3 : 1;
  for (const [si, s] of M.FILM_SHOTS.entries()) {
    const n = Math.max(2, Math.ceil((s.t1 - s.t0) / step));
    for (let k = 0; k <= n; k++) {
      const t = s.t0 + (s.t1 - s.t0) * Math.min(0.999, Math.max(0.001, k / n));
      let c;
      try {
        c = played(t, M.filmCamera(t));
      } catch (e) {
        continue;
      }
      const p = Array.from(c.position),
        q = Array.from(c.target);
      let f = q.map((v, i) => v - p[i]);
      const l = Math.hypot(...f);
      if (!(l > 0)) continue;
      f = f.map((v) => v / l);
      let r = [-f[2], 0, f[0]];
      const rl = Math.hypot(...r) || 1;
      r = r.map((v) => v / rl);
      const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
      const ty0 = Math.tan(((c.fovY || s.fov || 40) * Math.PI) / 360),
        ty = ty0 * ow;
      out.push({
        t,
        shot: si,
        p,
        f,
        r,
        u,
        ty,
        tx: (ty * 16) / 9,
        ps: H / (2 * ty0),
        bit: shotAt ? 1 << shotAt(t) : 0xff,
      });
    }
  }
  return out;
}

//
export function footprint(views, X, N, n, { mask = 0xff, margin = 1.15, cell = 1.5, twoSided = false } = {}) {
  const V = views.filter((v) => v.bit & mask),
    out = new Float32Array(n).fill(Infinity);
  if (!V.length) return out;
  //
  const map = new Map(),
    rep = new Int32Array(n),
    S = [];
  for (let i = 0; i < n; i++) {
    const x = X[i * 3],
      y = X[i * 3 + 1],
      z = X[i * 3 + 2],
      o = (N[i * 3] > 0 ? 1 : 0) | (N[i * 3 + 1] > 0 ? 2 : 0) | (N[i * 3 + 2] > 0 ? 4 : 0);
    const key =
      (((Math.floor(x / cell) + 4096) * 8192 + (Math.floor(y / cell) + 4096)) * 8192 + Math.floor(z / cell) + 4096) *
        8 +
      o;
    let s = map.get(key);
    if (s === undefined) {
      s = S.length;
      map.set(key, s);
      S.push(i);
    }
    rep[i] = s;
  }
  const F = new Float32Array(S.length).fill(Infinity);
  const nvw = V.length,
    C = new Float32Array(nvw * 15),
    DM = V.map((v) => v.depth || null);
  V.forEach((v, i) => C.set([...v.p, ...v.f, ...v.r, ...v.u, v.tx * margin, v.ty * margin, 1 / v.ps], i * 15));
  for (let s = 0; s < S.length; s++) {
    const i = S[s] * 3,
      x = X[i],
      y = X[i + 1],
      z = X[i + 2],
      nx = N[i],
      ny = N[i + 1],
      nz = N[i + 2];
    let best = Infinity;
    for (let o = 0; o < nvw * 15; o += 15) {
      const dx = x - C[o],
        dy = y - C[o + 1],
        dz = z - C[o + 2],
        zf = dx * C[o + 3] + dy * C[o + 4] + dz * C[o + 5];
      if (zf < 0.3) continue;
      const fp = zf * C[o + 14];
      if (fp >= best) continue;
      if (
        Math.abs(dx * C[o + 6] + dy * C[o + 7] + dz * C[o + 8]) > zf * C[o + 12] + cell ||
        Math.abs(dx * C[o + 9] + dy * C[o + 10] + dz * C[o + 11]) > zf * C[o + 13] + cell
      )
        continue;
      if (!twoSided && dx * nx + dy * ny + dz * nz > 0.35 * zf) continue;
      if (DM[o / 15] && !visible(DM[o / 15], dx, dy, dz, zf, cell, 4)) continue;
      best = fp;
    }
    F[s] = best;
  }
  for (let i = 0; i < n; i++) out[i] = F[rep[i]];
  return out;
}

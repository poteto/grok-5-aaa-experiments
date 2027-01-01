import { rnd, cl, ss, nz } from './noise.js';

export const JETTY = {
  tone: 0.65,
  group: 0.7,
  walk: 0.7,
  edge: 0.5,
  side: 0.75,
  fresh: 0.07,
  lift: 0.09,
  trim: [0.02, 0, -0.03],
  reach: 70,
};
const STRIDE = 40,
  WOOD = 3,
  DECK = 22;
const gs = (i, k, s) => cl((rnd(i, k, s) + rnd(i, k + 401, s) + rnd(i, k + 802, s) - 1.5) * 1.3, -1, 1);
const DEC = Float32Array.from({ length: 256 }, (_, i) => (i / 255) ** 2);
const enc = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (Math.sqrt(v) * 255 + 0.5) | 0);

export function jetties(B, K = JETTY, cams = null) {
  if (!B || !B.vb || !B.ib || !B.objs) return [];
  const U = new Uint8Array(B.vb),
    F = new Float32Array(B.vb),
    H = new Uint16Array(B.vb),
    I = B.ib,
    out = [];
  for (const b of B.objs) {
    const M = b.ctx && b.ctx.marine;
    if (!M || M.kind !== 'jetty' || !b.ranges || !b.ranges.length || !b.ctx.fromWorld) continue;
    if (
      cams &&
      cams.length &&
      b.center &&
      !cams.some((c) => {
        const d = [0, 1, 2].map((a) => b.center[a] - c.p[a]),
          f = [0, 1, 2].map((a) => c.t[a] - c.p[a]),
          l = Math.hypot(...d) || 1;
        return l < K.reach && (d[0] * f[0] + d[1] * f[1] + d[2] * f[2]) / l / (Math.hypot(...f) || 1) > 0.7;
      })
    )
      continue;
    let lo = Infinity,
      hi = -1;
    for (const r of b.ranges)
      for (let k = r.first; k < r.first + r.count; k++) {
        const v = I[k];
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
    if (hi < lo || hi - lo > 400000) continue;
    const n = hi - lo + 1;
    const wt = new Float32Array(n),
      r0 = b.ranges[0];
    for (let k = r0.first; k + 2 < r0.first + r0.count; k += 3) {
      const a = I[k] * 10,
        c = I[k + 1] * 10,
        d = I[k + 2] * 10;
      const ux = F[c] - F[a],
        uy = F[c + 1] - F[a + 1],
        uz = F[c + 2] - F[a + 2],
        vx = F[d] - F[a],
        vy = F[d + 1] - F[a + 1],
        vz = F[d + 2] - F[a + 2];
      const nx = uy * vz - uz * vy,
        ny = uz * vx - ux * vz,
        nz2 = ux * vy - uy * vx,
        ar = Math.hypot(nx, ny, nz2);
      if (F[a + 1] < 0.1) continue;
      wt[I[k] - lo] += ar;
      wt[I[k + 1] - lo] += ar;
      wt[I[k + 2] - lo] += ar;
    }
    const key = new Int32Array(n).fill(-1),
      P = new Map(),
      L = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const v = lo + i,
        o = v * STRIDE,
        m = U[o + 27];
      if (H[v * 20 + 19] !== b.index || (m !== WOOD && m !== DECK)) continue;
      const mode = Math.round(U[o + 15] / 32);
      if (mode !== 3 && mode !== 2) continue;
      const p = b.ctx.fromWorld([F[v * 10], F[v * 10 + 1], F[v * 10 + 2]]);
      L[i * 3] = p[0];
      L[i * 3 + 1] = p[1];
      L[i * 3 + 2] = p[2];
      const id = mode === 3 ? Math.floor(F[v * 10 + 5] / 8) * 256 + U[o + 28] : 100000 + U[o + 28] + m * 256;
      let q = P.get(id);
      if (!q) {
        q = { id, m, x0: 1e9, x1: -1e9, y0: 1e9, y1: -1e9, z0: 1e9, z1: -1e9 };
        P.set(id, q);
      }
      if (p[0] < q.x0) q.x0 = p[0];
      if (p[0] > q.x1) q.x1 = p[0];
      if (p[1] < q.y0) q.y0 = p[1];
      if (p[1] > q.y1) q.y1 = p[1];
      if (p[2] < q.z0) q.z0 = p[2];
      if (p[2] > q.z1) q.z1 = p[2];
      key[i] = id;
    }
    if (!P.size) continue;
    const seed = ((M.seed || b.ctx.seed || 1) % 9973) | 0,
      hw = M.hw || 1,
      walk = M.walk || 0,
      ww = cl((M.walkW || 0.4) * 0.7, 0.25, Math.max(0.3, hw * 0.4)),
      top = M.y ?? 0.8;
    for (const q of P.values()) {
      const cx = (q.x0 + q.x1) / 2,
        cy = (q.y0 + q.y1) / 2,
        cz = (q.z0 + q.z1) / 2;
      const along = q.x1 - q.x0 >= q.z1 - q.z0;
      q.deck = q.m === DECK || (q.y1 - q.y0 < 0.12 && Math.abs(q.y1 - top) < 0.15);
      const across = q.deck ? (along ? cz : cx) : cy + (along ? cz : cx) * 0.37,
        len = along ? cx : cz;
      const a = Math.round(across / 0.07),
        c = Math.round(len / 1.5),
        s = seed + (along ? 7 : 0) + (q.deck ? 0 : 101);
      const g = Math.floor(across / (q.deck ? 0.5 : 0.45)) + Math.floor(len / 2.5) * 97;
      const k = q.deck ? 1 : K.side;
      q.t = (gs(a, c, s) * K.tone + gs(g, 3, s + 5) * K.group) * k;
      q.w = gs(a, c + 50, s) * 0.5;
      if (q.deck && rnd(a, c, s + 9) < K.fresh) {
        q.t += 0.2;
        q.w = 1.8;
      }
      q.along = along;
    }
    const G = new Float32Array(n * 3),
      src = new Uint8Array(n * 4),
      cls = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const o = (lo + i) * STRIDE;
      src[i * 4] = U[o + 24];
      src[i * 4 + 1] = U[o + 25];
      src[i * 4 + 2] = U[o + 26];
      src[i * 4 + 3] = U[o + 27];
      if (key[i] < 0) continue;
      const q = P.get(key[i]),
        x = L[i * 3],
        z = L[i * 3 + 2];
      let t = q.t,
        w = q.w;
      cls[i] = q.deck ? 1 : 2;
      if (q.deck) {
        const wander = (nz(0, x * 0.25 + seed, 1.3) - 0.5) * 0.5 * Math.min(hw, 1.5);
        const on = 1 - ss(ww * 0.5, ww * 1.3, Math.abs(z - walk - wander));
        const rim = 1 - ss(0.05, 0.7, hw - Math.abs(z));
        const k = q.along ? 1 : 0.6;
        t += (K.walk * (on - 0.3) - K.edge * rim) * k;
        w += (0.5 * on - 0.4 * rim) * k;
      }
      G[i * 3] = t + w * 0.1;
      G[i * 3 + 1] = t;
      G[i * 3 + 2] = t - w * 0.12;
    }
    out.push({ name: b.name, at: lo, n, src, G, cls, wt, lift: K.lift || 0, trim: K.trim || [0, 0, 0] });
  }
  return out;
}

export function paint(J, s) {
  const { n, src, G, cls, wt } = J,
    out = src.slice();
  if (!s) return out;
  const s0 = new Float64Array(9),
    s1 = new Float64Array(9),
    E = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const c = cls[i];
    if (!c) continue;
    for (let a = 0; a < 3; a++) {
      const e = (E[i * 3 + a] = Math.exp(G[i * 3 + a] * s)),
        v = DEC[src[i * 4 + a]];
      s0[c * 3 + a] += Math.pow(v, 0.6) * wt[i];
      s1[c * 3 + a] += Math.pow(v * e, 0.6) * wt[i];
    }
  }
  const f = s0.map((v, i) => (s1[i] > 0 ? Math.pow(v / s1[i], 1 / 0.6) * (1 + (J.lift + J.trim[i % 3]) * s) : 1));
  for (let i = 0; i < n; i++) {
    const c = cls[i];
    if (!c) continue;
    for (let a = 0; a < 3; a++) out[i * 4 + a] = enc(DEC[src[i * 4 + a]] * E[i * 3 + a] * f[c * 3 + a]);
  }
  return out;
}

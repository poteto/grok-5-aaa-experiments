import { colPair } from '../../../engine/columns.js';

export function readBody(S, m) {
  const h = m?.h,
    c = h?.core;
  if (!c || !c.surf || !m.core || !m.sunk || !(h.frames > 1) || !(h.fps > 0)) return null;
  const n = c.nx * c.nz;
  if (m.core.length < n * h.frames * 4 || m.sunk.length < n * h.frames) return null;
  const G = S.meta.grid,
    map = new Int32Array(S.N).fill(-1),
    w = new Float32Array(S.N);
  const deck = Number.isFinite(h.deck) ? h.deck : 1e9;
  let any = 0;
  for (let k = 0; k < G.nz; k++)
    for (let i = 0; i < G.nx; i++) {
      const o = i + G.nx * k,
        x = G.x0 + (i + 0.5) * G.cell,
        z = G.z0 + (k + 0.5) * G.cell;
      const a = Math.floor((x - c.x0) / c.cell),
        b = Math.floor((z - c.z0) / c.cell);
      if (a < 0 || b < 0 || a >= c.nx || b >= c.nz) continue;
      const q = a + c.nx * b,
        shore = S.stat[o * 4 + 1];
      if (shore > 40 || S.builtD[o] < 0.4 || (m.coreF && m.coreF[q] > deck - 3) || (S.bed && S.bed.cells[o] > -2))
        continue;
      map[o] = q;
      w[o] = Math.min(1, (40 - shore) / 10);
      any++;
    }
  if (!any) return null;
  const off = (S.meta.simOffset ?? 0) - (h.simOffset ?? S.meta.simOffset ?? 0);
  return { m, n, map, w, off, d: new Float32Array(S.N), e: new Float32Array(S.N), G };
}

export function followBody(B, cur, t, gain) {
  const { m, n, map, w, d, e, G } = B,
    h = m.h;
  const x = Math.min(h.frames - 1, Math.max(0, (t + B.off - h.film0) * h.fps)),
    f0 = Math.min(h.frames - 2, Math.floor(x)),
    u = x - f0;
  const [K, k0] = colPair(m.core, f0, n * 4),
    [Sk, A] = colPair(m.sunk, f0, n),
    C = A + n,
    A4 = k0 / 4,
    C4 = A4 + n;
  for (let o = 0; o < d.length; o++) {
    d[o] = 0;
    const q = map[o];
    if (q < 0) continue;
    const a = K[(A4 + q) * 4],
      b = K[(C4 + q) * 4];
    if (!(a > -900) || !(b > -900)) continue;
    const top = (a + Sk[A + q]) * (1 - u) + (b + Sk[C + q]) * u,
      dn = cur[o * 4] - top;
    if (dn > 0.6) d[o] = Math.min(12, dn - 0.6 * Math.max(0, 1 - (dn - 0.6) / 1.5)) * w[o] * gain;
  }
  const nx = G.nx;
  for (let o = nx; o < d.length - nx; o++) e[o] = (d[o] * 2 + d[o - 1] + d[o + 1] + d[o - nx] + d[o + nx]) / 6;
  for (let o = nx; o < d.length - nx; o++) if (e[o] > 0) cur[o * 4] -= map[o] >= 0 ? Math.max(e[o], d[o] * 0.8) : e[o];
}

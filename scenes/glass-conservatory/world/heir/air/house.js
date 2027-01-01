import * as W from '../../layout.js';
import { dryAt } from './field.js';

const { clamp, ss } = W;
export const MAXM = 6;

function blur(src, w, h, r) {
  let a = Float32Array.from(src),
    b = new Float32Array(src.length);
  const pass = (s, d, n, m, sn, sm) => {
    for (let j = 0; j < m; j++) {
      const o = j * sm;
      let acc = 0;
      for (let i = -r; i <= r; i++) acc += s[o + clamp(i, 0, n - 1) * sn];
      for (let i = 0; i < n; i++) {
        d[o + i * sn] = acc / (2 * r + 1);
        acc += s[o + Math.min(i + r + 1, n - 1) * sn] - s[o + Math.max(i - r, 0) * sn];
      }
    }
  };
  for (let p = 0; p < 2; p++) {
    pass(a, b, w, h, 1, w);
    pass(b, a, h, w, w, 1);
  }
  return a;
}
const ground = (x, z) => {
  const g = W.groundH ? W.groundH(x, z) : 0;
  return Math.max(Number.isFinite(g) ? g : 0, W.L?.water ?? -0.2);
};

export function mistSources(engine, layout) {
  const out = [];
  const fall = (at, drop, k = 1, dir) => {
    if (!at || !(drop >= 0.4)) return;
    const d = dir || W.FONT?.dir || [0, 1],
      l = Math.hypot(d[0], d[d.length - 1]) || 1;
    out.push({
      id: 'fall',
      at: [...at],
      r: clamp(0.95 * drop, 0.6, 1.6),
      h: clamp(0.55 * drop, 0.35, 0.9),
      k,
      dir: [d[0] / l, d[d.length - 1] / l],
    });
  };
  const given = [...(engine?.hrAirFalls || []), ...(layout.falls || [])];
  for (const f of given) {
    const at = f.at || f.to || f.b;
    if (at) fall(at, f.drop ?? (f.top ?? f.from?.[1] ?? f.a?.[1] ?? at[1] + 1) - at[1], f.strength ?? 1, f.dir);
  }
  const NF = engine?.wtrNaveFalls;
  const spills =
    NF && !(NF.k <= 0.001) && Array.isArray(NF.B)
      ? NF.B.filter((s) => s?.to && s.from && s.kind !== 1 && (s.flow ?? 1) > 0 && s.from[1] - s.to[1] >= 0.4)
      : [];
  if (!given.length && spills.length) {
    let q = 0,
      drop = 0;
    const at = [0, 0, 0],
      dir = [0, 0];
    for (const s of spills) {
      const w = s.flow ?? 1,
        dx = s.to[0] - s.from[0],
        dz = s.to[2] - s.from[2],
        l = Math.hypot(dx, dz) || 1;
      q += w;
      for (let i = 0; i < 3; i++) at[i] += s.to[i] * w;
      dir[0] += (dx / l) * w;
      dir[1] += (dz / l) * w;
      drop += (s.from[1] - s.to[1]) * w;
    }
    fall(
      at.map((v) => v / q),
      drop / q,
      1,
      Math.hypot(...dir) > 0.1 * q ? dir : null,
    );
  }
  if (!given.length && !out.length) {
    const G = [];
    for (const s of [...(engine?.hrWater?.kit?.src || [])]
      .filter((s) => s.q > 0 && s.drop >= 0.4)
      .sort((a, b) => b.q - a.q)) {
      let g = G.find((g) => Math.hypot(g.x / g.q - s.x, g.z / g.q - s.z) < 1.5 && Math.abs(g.y - s.y) < 0.5);
      if (!g) G.push((g = { x: 0, y: s.y, z: 0, q: 0, drop: 0, dx: 0, dz: 0 }));
      g.x += s.x * s.q;
      g.z += s.z * s.q;
      g.q += s.q;
      g.drop += s.drop * s.q;
      g.dx += (s.d?.[0] || 0) * s.q;
      g.dz += (s.d?.[1] || 0) * s.q;
    }
    for (const g of G.sort((a, b) => b.drop - a.drop).slice(0, 3))
      fall(
        [g.x / g.q, g.y, g.z / g.q],
        g.drop / g.q,
        clamp(Math.sqrt(g.drop / 5), 0.4, 1.2),
        Math.hypot(g.dx, g.dz) > 0.2 * g.q ? [g.dx, g.dz] : null,
      );
  }
  const F = W.FONT_PTS;
  if (!given.length && !out.length && F?.poolHit && !engine?.hrWater?.legacyOff)
    fall(F.poolHit, (F.lip || F.spout)[1] - F.poolHit[1]);
  return out.slice(0, MAXM);
}

export function houseMap(layout, K, sources) {
  const L = W.L,
    cell = 0.25;
  const x0 = Math.min(L.x0, L.wx0) - 0.5,
    x1 = Math.max(L.x1, L.wx1) + 0.5,
    z0 = Math.min(L.z0, L.wz0) - 0.5,
    z1 = Math.max(L.z1, L.wz1) + 0.5;
  const nx = Math.ceil((x1 - x0) / cell),
    nz = Math.ceil((z1 - z0) / cell),
    N = nx * nz;
  const fl = new Float32Array(N),
    top = new Float32Array(N),
    hum = new Float32Array(N),
    dry = new Float32Array(N),
    mask = new Float32Array(N);
  let hi = 0;
  const leaks = (W.ROOF_LEAKS || []).filter((s) => s.p).map((s) => ({ at: s.p, k: s.strength ?? 1 }));
  for (let k = 0; k < nz; k++)
    for (let i = 0; i < nx; i++) {
      const x = x0 + (i + 0.5) * cell,
        z = z0 + (k + 0.5) * cell,
        j = k * nx + i;
      fl[j] = ground(x, z);
      top[j] = -50;
      if (!W.inside(x, 1.2, z, -0.05)) continue;
      let t = W.roofAt(x, z);
      if (!W.inMain(x, z, -0.05) && !W.inWing(x, z, -0.05)) t = (L.archSpring || 2.2) + (L.archHW || 1.2);
      top[j] = t;
      hi = Math.max(hi, t);
      mask[j] = 1;
      const wet = W.moisture ? W.moisture(x, z) : 0.5,
        bed = W.pathSD ? ss(-0.2, 1.0, W.pathSD(x, z)) : 1,
        water = W.poolSD ? 1 - ss(-0.5, 0.5, W.poolSD(x, z)) : 0;
      const pocket = 0.55 + 0.9 * ss(0.35, 0.65, W.fbm(x * 0.45, z * 0.45, 57, 2));
      let m = 0.7 + K.damp * ss(0.4, 0.9, wet) * bed * (1 - 0.7 * water) * pocket;
      if (W.inWing(x, z, 0)) m *= 1 + K.wing;
      for (const s of [...sources, ...leaks]) m += 0.5 * s.k * Math.exp(-((x - s.at[0]) ** 2 + (z - s.at[2]) ** 2) / 4);
      for (const r of layout.regions || []) {
        const R = Array.isArray(r.r) ? r.r : [r.r, r.r, r.r];
        const w = Math.exp(-(((x - r.at[0]) / R[0]) ** 2 + ((z - r.at[2]) / R[2]) ** 2) * 1.5);
        m *= 1 + ((r.k ?? 1) - 1) * w;
      }
      dry[j] = dryAt(x, z);
      hum[j] = m * (1 - K.dryAir * dry[j]);
    }
  const mb = blur(mask, nx, nz, 3),
    fill = (a) => {
      const b = blur(a, nx, nz, 3);
      return b.map((v, j) => (mb[j] > 1e-3 ? v / mb[j] : 0));
    };
  const H = fill(hum),
    D = fill(dry),
    G = blur(fl, nx, nz, 2),
    data = new Float32Array(N * 4);
  for (let j = 0; j < N; j++) {
    data[j * 4] = G[j];
    data[j * 4 + 1] = top[j];
    data[j * 4 + 2] = H[j];
    data[j * 4 + 3] = D[j];
  }
  return { x0, z0, nx, nz, cell, data, lo: [x0, -0.6, z0], hi: [x0 + nx * cell, hi + 0.2, z0 + nz * cell] };
}

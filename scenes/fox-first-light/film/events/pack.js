import { cl, sat } from './util.js';

export function packAir(air, o = {}) {
  const cls = [[], [], []];
  for (const q of air.parts) {
    const c = q.kind === 1 ? 0 : q.size > 0.005 ? 2 : 1;
    cls[c].push(q);
  }
  let nS = 0;
  for (const q of air.parts) nS += q.tr.length / 3;
  const rec = [];
  const H = new Float32Array(Math.max(1, air.parts.length) * 8),
    S = new Float32Array(Math.max(2, nS) * 4);
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9];
  const ranges = [];
  let i = 0,
    off = 0;
  const gain = o.gain ?? 1,
    sc = o.sc || 1;
  const xsOf = (q, c) => (3 * q.mass) / ((c === 0 ? 400 : 150) * Math.max(q.size, 1.5e-4));
  let tot = 0,
    fx0 = 1e9,
    fx1 = -1e9,
    fy0 = 1e9,
    fy1 = -1e9,
    fz0 = 1e9,
    fz1 = -1e9;
  for (const q of cls[0]) {
    tot += Math.sqrt(xsOf(q, 0));
    const [x, y, z] = q.tr;
    fx0 = Math.min(fx0, x);
    fx1 = Math.max(fx1, x);
    fy0 = Math.min(fy0, y);
    fy1 = Math.max(fy1, y);
    fz0 = Math.min(fz0, z);
    fz1 = Math.max(fz1, z);
  }
  const foot = Math.max(0.05, Math.max(fx1 - fx0, fz1 - fz0) * Math.max(0.3, fy1 - fy0));
  let phys = 0;
  for (const q of cls[0]) phys += xsOf(q, 0);
  const want = Math.min(phys, foot * (o.veil ?? 0.3)) * gain,
    kf = want / Math.max(tot, 1e-9);
  cls.forEach((L, c) => {
    const start = i,
      t0s = new Float32Array(L.length);
    let maxL = 0;
    L.forEach((q, k) => {
      const n = q.tr.length / 3,
        life = (n - 1 - (q.cut ? 1 - q.cut : 0)) / air.hz;
      const xs = xsOf(q, c),
        cap = 0.0012 * sc * sc;
      const area = c === 0 ? Math.sqrt(xs) * kf : (cap * (1 - Math.exp(-xs / (cap * 3))) + cap * 0.1) * gain;
      H.set([off, q.t0, n, life, q.size, area, c === 0 ? 1 : c === 1 ? 0 : 2, q.seed], i * 8);
      for (let s = 0; s < n; s++)
        for (let e = 0; e < 3; e++) {
          const v = q.tr[s * 3 + e];
          S[(off + s) * 4 + e] = v;
          if (v < lo[e]) lo[e] = v;
          if (v > hi[e]) hi[e] = v;
        }
      rec.push({ off, n, t0: q.t0, life, area, fine: c === 0 });
      t0s[k] = q.t0;
      maxL = Math.max(maxL, life);
      i++;
      off += n;
    });
    ranges.push({ start, n: L.length, t0s, maxL });
  });
  const L0 = lo.map((v) => v - 0.2),
    size = hi.map((v, k) => Math.max(0.5, v - lo[k] + 0.4));
  bakeDepth(S, rec, air.hz, L0, size, o.sun || [0.5, 0.3, -0.8]);
  return { H, S, ranges, lo: L0, size, count: i, hz: air.hz };
}

function bakeDepth(S, rec, hz, lo, size, sun) {
  if (!rec.length) return;
  const D = [16, 12, 16],
    vs = size.map((v, k) => v / D[k]),
    kx = 1 / (vs[0] * vs[1]),
    G = new Float32Array(D[0] * D[1] * D[2]);
  const sl = Math.hypot(...sun) || 1,
    L = sun.map((v) => v / sl);
  let f0 = 1e9,
    f1 = -1e9;
  for (const r of rec) {
    r.f = Math.round(r.t0 * hz);
    f0 = Math.min(f0, r.f);
    f1 = Math.max(f1, r.f + r.n);
  }
  const bins = Array.from({ length: f1 - f0 + 1 }, () => []);
  for (const r of rec) for (let s = 0; s < r.n; s++) bins[r.f - f0 + s].push(r, s);
  const at = (x, y, z) =>
    x < 0 || y < 0 || z < 0 || x >= D[0] || y >= D[1] || z >= D[2] ? 0 : G[(z * D[1] + y) * D[0] + x];
  const cell = (o, k) => (S[o + k] - lo[k]) / vs[k];
  for (const B of bins) {
    if (!B.length) continue;
    G.fill(0);
    for (let i = 0; i < B.length; i += 2) {
      const r = B[i],
        s = B[i + 1],
        o = (r.off + s) * 4,
        age = s / hz;
      const fade = r.fine ? sat(age / 0.05) * (1 - sat((age / r.life - 0.2) / 0.8)) : 1;
      const x = cl(cell(o, 0) | 0, 0, D[0] - 1),
        y = cl(cell(o, 1) | 0, 0, D[1] - 1),
        z = cl(cell(o, 2) | 0, 0, D[2] - 1);
      G[(z * D[1] + y) * D[0] + x] += r.area * fade * kx;
    }
    for (let i = 0; i < B.length; i += 2) {
      const o = (B[i].off + B[i + 1]) * 4,
        x = cell(o, 0),
        y = cell(o, 1),
        z = cell(o, 2),
        c = at(x | 0, y | 0, z | 0);
      let od = c * 0.5,
        up = c * 0.5;
      for (let k = 1; k <= 5; k++) {
        od += at(Math.floor(x + L[0] * k), Math.floor(y + L[1] * k), Math.floor(z + L[2] * k));
        up += at(x | 0, (y | 0) + k, z | 0);
      }
      S[o + 3] = Math.min(1023, Math.round(od * 64)) * 1024 + Math.min(1023, Math.round(up * 64));
    }
  }
}
const lower = (a, t) => {
  let l = 0,
    h = a.length;
  while (l < h) {
    const m = (l + h) >> 1;
    if (a[m] < t) l = m + 1;
    else h = m;
  }
  return l;
};
export function window_(r, t) {
  const a = lower(r.t0s, t - r.maxL - 0.25),
    b = lower(r.t0s, t + 1e-4);
  return [r.start + a, Math.max(0, b - a)];
}

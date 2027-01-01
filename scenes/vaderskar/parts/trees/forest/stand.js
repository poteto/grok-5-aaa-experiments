export const SSTRIDE = 16;

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
function h2(i, j, k) {
  let a = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k, 1442695041);
  a = Math.imul(a ^ (a >>> 13), 1274126177);
  return ((a ^ (a >>> 16)) >>> 0) / 4294967296;
}
function vn(x, z, k) {
  const i = Math.floor(x),
    j = Math.floor(z),
    u = x - i,
    v = z - j,
    a = u * u * (3 - 2 * u),
    b = v * v * (3 - 2 * v);
  return (
    (h2(i, j, k) * (1 - a) + h2(i + 1, j, k) * a) * (1 - b) + (h2(i, j + 1, k) * (1 - a) + h2(i + 1, j + 1, k) * a) * b
  );
}

export function crownBody(m) {
  if (!m.count) return { y: m.H * 0.5, hy: m.H * 0.5, r: 0.3, taper: 0, dens: 0, lo: 0, hi: m.H };
  const ys = new Float32Array(m.count);
  for (let i = 0; i < m.count; i++) ys[i] = m.data[i * 16 + 1];
  ys.sort();
  const lo = ys[Math.floor(m.count * 0.04)],
    hi = Math.max(lo + 0.5, ys[Math.floor(m.count * 0.985)] + 0.15);
  let rl = 0,
    nl = 0,
    ru = 0,
    nu = 0;
  for (let i = 0; i < m.count; i++) {
    const o = i * 16,
      t = (m.data[o + 1] - lo) / (hi - lo),
      d = Math.hypot(m.data[o] - m.cx, m.data[o + 2] - m.cz);
    if (t < 0.4) {
      rl += d;
      nl++;
    } else if (t > 0.65) {
      ru += d;
      nu++;
    }
  }
  rl /= Math.max(1, nl);
  ru /= Math.max(1, nu);
  const taper = clamp(1 - ru / Math.max(rl, 0.1), 0, 0.8);
  const vol = (4.19 * m.cr * m.cr * (hi - lo)) / 2;
  const dens = clamp(((m.sil || vol) / Math.max(vol, 0.5)) * 0.9, 0.35, 1.6);
  return { y: (lo + hi) / 2, hy: (hi - lo) / 2, r: m.cr * 0.95, taper, dens, lo, hi };
}

export function standLight(TD, N, cap, models, bodies) {
  const out = new Float32Array(Math.max(1, cap) * SSTRIDE),
    ou = new Uint32Array(out.buffer);
  ou.fill(0xffffffff);
  for (let i = 0; i < cap; i++) out.set([1, 1, 0, 0, 0, 0, 0, 0], i * SSTRIDE);
  for (let i = 0; i < N; i++) {
    const q = i * 16,
      mi = TD[q + 7] | 0,
      m = models[mi],
      b = bodies[mi],
      s = TD[q + 3],
      c = TD[q + 4],
      sn = TD[q + 5],
      w = TD[q + 6];
    const x = TD[q] + ((c * m.cx - sn * m.cz) * w + TD[q + 12] * b.y) * s,
      z = TD[q + 2] + ((sn * m.cx + c * m.cz) * w + TD[q + 13] * b.y) * s;
    out[i * SSTRIDE + 2] = vn(x / 23, z / 23, 7) * 2 - 1;
    out[i * SSTRIDE + 3] = vn(x / 31 + 9, z / 31, 8) * 2 - 1;
  }
  return { out };
}

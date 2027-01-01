const TAU = Math.PI * 2;
export function rng(seed) {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const fl = (x) => {
  const s = (+x).toFixed(5);
  return s === '-0.00000' ? '0.00000' : s;
};

export function describe({ dir, speed, loop, looping = true, field, seed = 1 }) {
  const l = Math.hypot(dir[0], dir[1]) || 1,
    dx = field?.dx ?? dir[0] / l,
    dz = field?.dz ?? dir[1] / l,
    U = field?.speed ?? speed;
  const R = rng(seed * 977 + 13),
    broad = [];
  if (field?.m && field.m.length >= 8) {
    for (let o = 0; o < field.m.length; o += 8)
      broad.push({
        kx: field.m[o],
        kz: field.m[o + 1],
        w: field.m[o + 2],
        A: field.m[o + 3],
        ph: field.m[o + 4],
        ph2: field.m[o + 7],
      });
  } else {
    for (let i = 0; i < 10; i++) {
      const c = Math.round(((2 + i * i * 0.4 + i) * loop) / 24),
        w = (TAU * c) / loop,
        kx = w / (0.8 * U);
      broad.push({ kx, kz: kx * (R() - 0.5) * 1.4, w, A: 1 / Math.pow(c, 0.15), ph: R() * TAU, ph2: R() * TAU });
    }
  }
  const unit = (a, k = 'A') => {
    const s = Math.sqrt(a.reduce((q, m) => q + 0.5 * m[k] * m[k], 0)) || 1;
    a.forEach((m) => (m[k] /= s));
    return a;
  };
  for (const m of broad) {
    m.G = m.A;
    m.A *= Math.min(1.5, Math.pow(m.w / TAU / 0.5, 0.8));
  }
  unit(broad);
  unit(broad, 'G');
  const fine = [];
  for (let i = 0; i < 7; i++) {
    const f = 0.55 + i * 0.27 + R() * 0.1,
      c = Math.max(1, Math.round(f * loop)),
      w = (TAU * c) / loop,
      conv = U * (0.24 + 0.1 * R()),
      kx = w / conv;
    fine.push({
      kx,
      kz: kx * (R() < 0.5 ? -1 : 1) * (0.35 + 0.75 * R()),
      w,
      A: 1 / Math.sqrt(f),
      ph: R() * TAU,
      ph2: R() * TAU,
    });
  }
  unit(fine);
  return { dx, dz, U, loop, looping, broad, fine };
}

export function responseWGSL(list, hz, zeta) {
  const wn = TAU * hz;
  let v = 0;
  const r = list.map((m) => {
    const b = m.w / wn,
      re = 1 - b * b,
      im = 2 * zeta * b,
      A = m.A / Math.hypot(re, im);
    v += 0.5 * A * A;
    return { ...m, A, ph: m.ph - Math.atan2(im, re), ph2: m.ph2 - Math.atan2(im, re) };
  });
  const n = 1 / Math.sqrt(v),
    term = (m, p) => `${fl(m.A * n)} * cos(${fl(m.w)} * t - ${fl(m.kx)} * s - ${fl(m.kz)} * c + ${fl(p)})`;
  return { u: r.map((m) => term(m, m.ph)).join(' + '), v: r.map((m) => term(m, m.ph2)).join(' + ') };
}
export const WARP = 's + 2.2 * sin(c * 0.55 + s * 0.21) + 0.8 * sin(c * 1.13 - s * 0.47 + 1.3)';

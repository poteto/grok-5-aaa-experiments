export const RINGS = [
  [0.03, 8, 1.0],
  [0.32, 8, 0.55],
  [0.78, 6, 0.45],
  [1.5707, 1, 0.6],
];
export const VIEWS = [];
export const ROFF = [];
RINGS.forEach(([el, n, q], e) => {
  ROFF.push(VIEWS.length);
  for (let a = 0; a < n; a++) {
    const az = (a / n) * Math.PI * 2,
      d = n === 1 ? [0, 1, 0] : [Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az)];
    VIEWS.push({ e, el, az, q, d, ...basis(d) });
  }
});
export const NVW = VIEWS.length;
function norm(a) {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
}
function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}
export function basis(d) {
  let r = cross([0, 1, 0], d);
  r = Math.hypot(...r) < 1e-3 ? [1, 0, 0] : norm(r);
  return { r, u: cross(d, r) };
}

export const ALIGN = 16,
  MIPS = 5,
  GRID = 8;

function extent(Q, V) {
  let x0 = 1e9,
    x1 = -1e9,
    y0 = 1e9,
    y1 = -1e9,
    z0 = 1e9,
    z1 = -1e9;
  const rx = V.r[0],
    ry = V.r[1],
    rz = V.r[2],
    ux = V.u[0],
    uy = V.u[1],
    uz = V.u[2],
    dx = V.d[0],
    dy = V.d[1],
    dz = V.d[2];
  for (let i = 0; i < Q.length; i += 4) {
    const x = Q[i],
      y = Q[i + 1],
      z = Q[i + 2],
      r = Q[i + 3];
    const a = x * rx + y * ry + z * rz,
      b = x * ux + y * uy + z * uz,
      d = x * dx + y * dy + z * dz;
    if (a - r < x0) x0 = a - r;
    if (a + r > x1) x1 = a + r;
    if (b - r < y0) y0 = b - r;
    if (b + r > y1) y1 = b + r;
    if (d - r < z0) z0 = d - r;
    if (d + r > z1) z1 = d + r;
  }
  if (!Q.length) {
    x0 = y0 = z0 = -0.5;
    x1 = y1 = z1 = 0.5;
  }
  return {
    cx: (x0 + x1) / 2,
    cy: (y0 + y1) / 2,
    hx: Math.max(0.2, (x1 - x0) / 2),
    hy: Math.max(0.2, (y1 - y0) / 2),
    cz: (z0 + z1) / 2,
    hz: Math.max(0.2, (z1 - z0) / 2),
  };
}
function boxOf(P, n) {
  let a = 1e9,
    b = 1e9,
    c = 1e9,
    d = -1e9,
    e = -1e9,
    f = -1e9;
  for (let i = 0; i < n * 4; i += 4) {
    const r = P[i + 3],
      x = P[i],
      y = P[i + 1],
      z = P[i + 2];
    a = Math.min(a, x - r);
    d = Math.max(d, x + r);
    b = Math.min(b, y - r);
    e = Math.max(e, y + r);
    c = Math.min(c, z - r);
    f = Math.max(f, z + r);
  }
  return [
    [a, b, c],
    [d, e, f],
  ];
}
function boundOf(P, n, c) {
  let bound = 0.5;
  const cx = c[0],
    cy = c[1],
    cz = c[2];
  for (let i = 0; i < n * 4; i += 4) {
    const x = P[i] - cx,
      y = P[i + 1] - cy,
      z = P[i + 2] - cz,
      r = P[i + 3],
      room = (bound - r) * 0.9999;
    if (room > 0 && x * x + y * y + z * z < room * room) continue;
    bound = Math.max(bound, Math.hypot(x, y, z) + r);
  }
  return bound;
}

export function layoutViews(models, { texels = 16e6, maxSide = 256, width = 4096, weight = null } = {}) {
  const per = models.map((m, mi) => {
    const P = m.pts,
      n = P.length / 4;
    const [lo, hi] = boxOf(P, n);
    if (!n) {
      lo.fill(-0.5);
      hi.fill(0.5);
    }
    lo[1] = Math.max(lo[1], -0.3);
    const c = lo.map((v, k) => (v + hi[k]) / 2);
    const bound = boundOf(P, n, c);
    const step = Math.max(1, Math.floor(n / 1500));
    let nq = 0;
    for (let i = 0; i < n; i += i < m.count ? step : 1) nq++;
    const Q = new Float64Array(nq * 4);
    for (let i = 0, o = 0; i < n; i += i < m.count ? step : 1, o += 4) {
      Q[o] = P[i * 4] - c[0];
      Q[o + 1] = Math.max(P[i * 4 + 1], -0.2) - c[1];
      Q[o + 2] = P[i * 4 + 2] - c[2];
      Q[o + 3] = P[i * 4 + 3] * 1.25 + 0.05;
    }
    const vs = VIEWS.map((V) => extent(Q, V));
    const size = Math.max(m.H, m.cr * 2);
    const side =
      Math.min(maxSide, maxSide * Math.min(1, 0.4 + size / 14)) *
      (m.dead || !m.count ? 0.6 : 1) *
      (weight ? weight[mi] : m.v?.hero ? 1.2 : 1);
    return { c, bound, vs, side, size };
  });
  const dims = (M, v, i, k) => {
    const s = Math.min(maxSide * 1.25, M.side * VIEWS[i].q * k),
      mpp = (2 * Math.max(v.hx, v.hy)) / s;
    const al = (x) => Math.max(ALIGN * 2, Math.ceil(x / ALIGN) * ALIGN);
    return [al((2 * v.hx) / mpp), al((2 * v.hy) / mpp)];
  };
  let k = 1;
  for (let it = 0; it < 4; it++) {
    let t = 0;
    for (const M of per)
      M.vs.forEach((v, i) => {
        const [w, h] = dims(M, v, i, k);
        t += w * h;
      });
    if (t <= texels * 1.03) break;
    k *= Math.sqrt(texels / t);
  }
  const all = [];
  for (const M of per)
    M.vs.forEach((v, i) => {
      [v.w, v.h] = dims(M, v, i, k);
      const mpp = Math.max((2 * v.hx) / (v.w - 4), (2 * v.hy) / (v.h - 4));
      v.hx = (v.w * mpp) / 2;
      v.hy = (v.h * mpp) / 2;
      v.mpp = mpp;
      all.push(v);
    });
  let tot = 0;
  for (const v of all) tot += v.w * v.h;
  const W = Math.min(8192, Math.max(width, tot > 12e6 ? 8192 : 4096));
  all.sort((a, b) => b.h - a.h || b.w - a.w);
  let x = 0,
    y = 0,
    sh = 0;
  for (const v of all) {
    if (x + v.w > W) {
      x = 0;
      y += sh;
      sh = 0;
    }
    v.x = x;
    v.y = y;
    x += v.w;
    sh = Math.max(sh, v.h);
  }
  const H = Math.max(64, Math.ceil((y + sh) / 64) * 64);
  return { per, W, H, scale: k };
}

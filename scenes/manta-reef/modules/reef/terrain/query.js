import { CHUNK, REGION, NCX, NCZ, glook } from './common.js';

const MINX = REGION.minX,
  MINZ = REGION.minZ,
  MAXX = REGION.maxX,
  MAXZ = REGION.maxZ;

function lattice(D, b, b2, NY, u, v, w) {
  const d0 = D[b],
    d1 = D[b + 1],
    d2 = D[b2],
    d3 = D[b2 + 1];
  const a0 = d0 + (D[b + NY] - d0) * u,
    a1 = d1 + (D[b + 1 + NY] - d1) * u;
  const c0 = d2 + (D[b2 + NY] - d2) * u,
    c1 = d3 + (D[b2 + 1 + NY] - d3) * u;
  const p = a0 + (a1 - a0) * v,
    q = c0 + (c1 - c0) * v;
  return p + (q - p) * w;
}
function topAt(T, c, W, u, w) {
  const t0 = T[c] + (T[c + 1] - T[c]) * u,
    t1 = T[c + W] + (T[c + W + 1] - T[c + W]) * u;
  return t0 + (t1 - t0) * w;
}

function colSdf(D, b, b2, NY, oy, h, gq, lim, top, u, w, y) {
  const fy = (y - oy) / h;
  if (fy >= NY - 1) return Math.max((y - top) * 0.7, 0.1);
  if (fy < 0) return Math.min(-0.5, y - top);
  const k = fy | 0,
    d = lattice(D, b + k, b2 + k, NY, u, fy - k, w) * gq;
  if (d > lim) {
    const a = (y - top) * 0.7;
    if (a > d) return a;
  } else if (d < -lim) {
    const a = y - top;
    if (a < d) return a;
  }
  return d;
}

export function makeQuery(P, grids, sandH, farH) {
  const fallback = (x, z) => {
    if (x >= MINX && x <= MAXX && z >= MINZ && z <= MAXZ) return glook(P.core, x, z) - 0.75;
    return farH(x, z);
  };
  const gridAt = (x, z) => {
    const i = Math.floor((x - MINX) / CHUNK),
      j = Math.floor((z - MINZ) / CHUNK);
    return i < 0 || j < 0 || i >= NCX || j >= NCZ ? null : grids[j * NCX + i];
  };
  const rockSdf = (x, y, z) => {
    const gi = Math.floor((x - MINX) / CHUNK),
      gj = Math.floor((z - MINZ) / CHUNK);
    const g = gi < 0 || gj < 0 || gi >= NCX || gj >= NCZ ? null : grids[gj * NCX + gi];
    if (!g) return y - fallback(x, z);
    const h = g.h,
      W = g.W,
      NY = g.NY,
      W2 = W - 2;
    const fx = (x - g.x0) / h,
      fz = (z - g.z0) / h,
      fy = (y - g.oy) / h;
    let i = fx | 0,
      j = fz | 0;
    i = i < 0 ? 0 : i > W2 ? W2 : i;
    j = j < 0 ? 0 : j > W2 ? W2 : j;
    const u = fx - i,
      w = fz - j,
      c = j * W + i;
    if (fy >= NY - 1) return Math.max((y - topAt(g.top, c, W, u, w)) * 0.7, 0.1);
    if (fy < 0) return Math.min(-0.5, y - topAt(g.top, c, W, u, w));
    const k = fy | 0,
      v = fy - k,
      D = g.data,
      b = c * NY + k,
      b2 = b + W * NY,
      gq = g.q;
    const d0 = D[b],
      d1 = D[b + 1],
      d2 = D[b2],
      d3 = D[b2 + 1];
    const a0 = d0 + (D[b + NY] - d0) * u,
      a1 = d1 + (D[b + 1 + NY] - d1) * u;
    const c0 = d2 + (D[b2 + NY] - d2) * u,
      c1 = d3 + (D[b2 + 1 + NY] - d3) * u;
    const p = a0 + (a1 - a0) * v,
      q = c0 + (c1 - c0) * v;
    const d = (p + (q - p) * w) * gq;
    const lim = 127 * gq * 0.9;
    if (d > lim) {
      const a = (y - topAt(g.top, c, W, u, w)) * 0.7;
      if (a > d) return a;
    } else if (d < -lim) {
      const a = y - topAt(g.top, c, W, u, w);
      if (a < d) return a;
    }
    return d;
  };
  const sdf = (x, y, z) => Math.min(rockSdf(x, y, z), y - sandH(x, z));
  const rockTop = (x, z) => {
    const g = gridAt(x, z);
    if (!g) return fallback(x, z);
    const h = g.h,
      W = g.W,
      NY = g.NY,
      W2 = W - 2,
      oy = g.oy,
      gq = g.q,
      lim = 127 * gq * 0.9,
      D = g.data,
      T = g.top;
    const fx = (x - g.x0) / h,
      fz = (z - g.z0) / h;
    let i = fx | 0,
      j = fz | 0;
    i = i < 0 ? 0 : i > W2 ? W2 : i;
    j = j < 0 ? 0 : j > W2 ? W2 : j;
    const u = fx - i,
      w = fz - j,
      c = j * W + i,
      b0 = c * NY,
      b2 = b0 + W * NY,
      top = topAt(T, c, W, u, w);
    let y = Math.max(T[c], T[c + 1], T[c + W], T[c + W + 1]) + h;
    let prev = colSdf(D, b0, b2, NY, oy, h, gq, lim, top, u, w, y);
    for (let s = 0; s < NY && y > oy; s++) {
      const y2 = y - h,
        d = colSdf(D, b0, b2, NY, oy, h, gq, lim, top, u, w, y2);
      if (d < 0) {
        let a = y2,
          b = y,
          da = d,
          db = prev;
        for (let it = 0; it < 4; it++) {
          const m = a + ((b - a) * da) / (da - db);
          const dm = colSdf(D, b0, b2, NY, oy, h, gq, lim, top, u, w, m);
          if (dm < 0) {
            a = m;
            da = dm;
          } else {
            b = m;
            db = dm;
          }
        }
        return a + ((b - a) * da) / (da - db);
      }
      y = y2;
      prev = d;
    }
    return oy;
  };
  const normalAt = (f, x, y, z, e = 0.12) => {
    const nx = f(x + e, y, z) - f(x - e, y, z),
      ny = f(x, y + e, z) - f(x, y - e, z),
      nz = f(x, y, z + e) - f(x, y, z - e);
    const l = Math.hypot(nx, ny, nz);
    return l > 1e-8 ? [nx / l, ny / l, nz / l] : [0, 1, 0];
  };
  const surfaceAt = (x, z) => {
    const s = sandH(x, z),
      y = rockTop(x, z);
    if (y <= s + 0.02) return { y: s, normal: [0, 1, 0], sand: 1, kind: 'sand', ao: 1 };
    const n = normalAt(rockSdf, x, y, z);
    const d = rockSdf(x + n[0] * 0.6, y + n[1] * 0.6, z + n[2] * 0.6);
    return { y, normal: n, sand: 0, kind: 'rock', ao: Math.min(1, Math.max(0.3, 0.5 + d)) };
  };
  const raycast = (o, d, maxT = 100) => {
    let t = 0;
    for (let i = 0; i < 400 && t < maxT; i++) {
      const x = o[0] + d[0] * t,
        y = o[1] + d[1] * t,
        z = o[2] + d[2] * t,
        s = sdf(x, y, z);
      if (s < 0.01) return { t, pos: [x, y, z], normal: normalAt(sdf, x, y, z) };
      t += Math.max(s * 0.8, 0.02);
    }
    return null;
  };
  return { rockSdf, sdf, rockTop, surfaceAt, raycast, normalAt };
}

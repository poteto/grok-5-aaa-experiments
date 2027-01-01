import { cl, at } from './gen-util.js';

const P = new Float32Array(6),
  Q = new Float32Array(6);
let FLOOR = 0.1;

function shoot(B, R, x, y, z, dx, dy, dz, len, m, g, r, t0, t1, jit) {
  let l = 1 / (Math.sqrt(dx * dx + dy * dy + dz * dz) || 1);
  dx *= l;
  dy *= l;
  dz *= l;
  const dl = len / m,
    h = dl * 0.5,
    gk = g / m;
  for (let i = 0; i < m; i++) {
    if (y < FLOOR) {
      if (g > 0) break;
      dy = Math.abs(dy) + 0.2;
    }
    const f = (i + 0.5) / m;
    dy -= gk * (g > 0 ? 1.6 : 1.2);
    dx += (R() - 0.5) * jit;
    dz += (R() - 0.5) * jit;
    l = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);
    dx *= l;
    dy *= l;
    dz *= l;
    B.add(
      x + dx * h,
      y + dy * h,
      z + dz * h,
      dx * h * 1.05,
      dy * h * 1.05,
      dz * h * 1.05,
      r * (1.1 - 0.45 * f) * (0.85 + 0.3 * R()),
      t0 + (t1 - t0) * f + (R() - 0.5) * 0.05,
      0,
    );
    x += dx * dl;
    y += dy * dl;
    z += dz * dl;
  }
}

function branch(x, y, z, dx, dy, dz, len, n, g, lift, R, jit) {
  const p = new Float32Array((n + 1) * 3);
  p[0] = x;
  p[1] = y;
  p[2] = z;
  const dl = len / n;
  for (let i = 0; i < n; i++) {
    const f = (i + 0.5) / n;
    dy += (-g * (1 - f * 0.5) + lift * f * f * 2) / n;
    dx += (R() - 0.5) * jit;
    dz += (R() - 0.5) * jit;
    if (y + dy * dl < FLOOR * 2) dy = Math.abs(dy) * 0.5 + 0.05;
    const l = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);
    dx *= l;
    dy *= l;
    dz *= l;
    x += dx * dl;
    y += dy * dl;
    z += dz * dl;
    p[i * 3 + 3] = x;
    p[i * 3 + 4] = y;
    p[i * 3 + 5] = z;
  }
  return p;
}
function wood(B, p, r, upto) {
  const n = p.length / 3 - 1;
  for (let i = 0; i < n * upto; i++) {
    const o = i * 3;
    B.seg(p[o], p[o + 1], p[o + 2], p[o + 3], p[o + 4], p[o + 5], r * (1 - (0.7 * i) / n), 0.4, 1);
  }
}

export function dressLimb(T, L, budget, R) {
  FLOOR = T.H * 0.008;
  const step = 0.15 * T.unit * (T.detail < 1 ? 1 / Math.sqrt(T.fine) : 1);
  clump(T, L, budget, R, step, step * 0.5, L.tone, cl(L.inner, 0, 0.7), cl(L.len / (1.8 * T.sk), 0.2, 1.3));
}

function clump(T, L, budget, R, step, rad, tone0, inner, sizeK) {
  const { B, sk, Hb } = T;
  const leafy = L.len * (1 - inner);
  const nSec = cl(Math.round((leafy / (0.3 * sk)) * 1.5), 2, 24);
  const per = budget / nSec;
  for (let i = 0; i <= nSec; i++) {
    const t = Math.min(1, (i + R() * 0.7) / nSec),
      f = inner + (1 - inner) * t;
    at(L.p, f, P);
    let px = -P[5],
      pz = P[3];
    const pl = Math.sqrt(px * px + pz * pz) || 1;
    px /= pl;
    pz /= pl;
    const sd = i & 1 ? 1 : -1,
      end = i === nSec;
    const len = end ? 0.2 * sk : Math.max(0.2 * sk, Math.min(L.len * Hb.sec, 1.5 * sk) * (1 - 0.6 * t) * R.r(0.6, 1.3));
    const p = branch(
      P[0],
      P[1],
      P[2],
      P[3] * 0.7 + (end ? 0 : px * sd * 0.8),
      P[4] * 0.5 + R.r(0.0, 0.4),
      P[5] * 0.7 + (end ? 0 : pz * sd * 0.8),
      len,
      4,
      0.1,
      1.2,
      R,
      0.3,
    );
    if (!end) wood(B, p, Math.max(0.006, L.r * 0.4 * (1 - f * 0.5)), 0.8);
    const tn = tone0 + (f - 0.6) * 0.2 + R.g() * 0.04;
    const nb = cl(Math.round(per / (16 * T.fine)), 1, 16),
      each = per / nb;
    for (let b = 0; b < nb; b++) {
      at(p, b === 0 ? 1 : R.r(0.45, 0.95), Q);
      let bx = Q[0],
        by = Q[1],
        bz = Q[2],
        dx = Q[3],
        dy = Q[4] + 0.3,
        dz = Q[5];
      if (b > 0) {
        const o = 0.25 * sk * R.r(0.6, 1.4),
          s2 = b & 1 ? 1 : -1;
        dx += -Q[5] * s2 * 0.9 + R.g() * 0.3;
        dz += Q[3] * s2 * 0.9 + R.g() * 0.3;
        const l = Math.hypot(dx, dy, dz);
        const nx = bx + (dx / l) * o,
          ny = by + (dy / l) * o,
          nz = bz + (dz / l) * o;
        B.seg(bx, by, bz, nx, ny, nz, 0.008 * sk + 0.004, 0.4, 1);
        bx = nx;
        by = ny;
        bz = nz;
      }
      const l = Math.hypot(dx, dy, dz);
      dx *= l;
      dy *= l;
      dz *= l;
      const bl = (0.32 + 0.22 * sizeK) * sk * R.r(0.8, 1.3),
        k = Math.max(2, Math.round(each / 2));
      for (let j = 0; j < k; j++) {
        const q = R(),
          a = R() * 6.283,
          s = 1.3 * (1.1 - q * 0.6);
        const cx = bx + dx * bl * (q - 0.4),
          cy = by + dy * bl * (q - 0.4),
          cz = bz + dz * bl * (q - 0.4);
        shoot(
          B,
          R,
          cx,
          cy,
          cz,
          dx + Math.cos(a) * s,
          dy + R.g() * 0.6 * s,
          dz + Math.sin(a) * s,
          bl * R.r(0.4, 0.7),
          2,
          -0.4,
          rad * 0.9,
          tn - 0.08 + q * 0.1,
          tn + 0.06 + q * 0.1,
          0.1,
        );
      }
    }
  }
}

export function dressLeader(T, s, R) {
  const { B, H } = T,
    len = H * 0.08,
    n = Math.round(60 * T.detail) + 10,
    r = 0.05 * T.unit;
  FLOOR = 0;
  for (let i = 0; i < n; i++) {
    const t = i / n,
      y = s.top - len * (1 - t) - len * 0.08,
      b = s.fn(Math.min(y, s.y1)),
      a = i * 2.4,
      o = (1 - t) * 1.3 + 0.1;
    shoot(
      B,
      R,
      b[0],
      y,
      b[1],
      Math.cos(a) * o,
      1,
      Math.sin(a) * o,
      len * (0.5 - 0.38 * t) * R.r(0.7, 1.2),
      3,
      -0.3,
      r * (1.1 - 0.6 * t),
      0.58,
      0.66,
      0.1,
    );
  }
}

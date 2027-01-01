import { packThicket } from './thicket.js';
export const REACH = 0.4,
  RMAX = 0.06;

let C3,
  D1,
  cap = 0;
const q8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);
const s8 = (v) => Math.round((v < -1 ? -1 : v > 1 ? 1 : v) * 127);
const dist = (F, a, b) => Math.hypot(F[a * 8] - F[b * 8], F[a * 8 + 1] - F[b * 8 + 1], F[a * 8 + 2] - F[b * 8 + 2]);

export function recoverGrowth(M, v0, v1, i0, i1, site, form) {
  grow(M, v0, v1, i0, i1, site, form);
  packThicket(M, v0, v1, i0, i1, site);
}
function grow(M, v0, v1, i0, i1, site, form) {
  const n = v1 - v0;
  if (n <= 0 || site.dist > 40) return;
  if (n > cap) {
    cap = Math.max(8192, n * 2);
    C3 = new Float32Array(cap * 4);
    D1 = new Float32Array(cap);
  }
  const { F, S, U, H, I } = M;
  let t = i0;
  while (t < i1) {
    let a = I[t] - v0,
      b = a,
      t0 = t;
    let k = t;
    for (; k < i1; k += 3) {
      const x = I[k] - v0,
        y = I[k + 1] - v0,
        z = I[k + 2] - v0;
      const m0 = Math.min(x, y, z),
        m1 = Math.max(x, y, z);
      if (k > t0 && m0 > b) break;
      if (m0 < a) a = m0;
      if (m1 > b) b = m1;
    }
    part(F, S, U, H, I, v0 + a, v0 + b, t0, k, site, form);
    t = k;
  }
}

function part(F, S, U, H, I, a, b, t0, t1, site, form) {
  const cnt = b - a + 1;
  const x0 = I[t0],
    y0 = I[t0 + 1],
    z0 = I[t0 + 2];
  const tubeRun = x0 === a && y0 === a + 1 && z0 > a + 2;
  const mode = H[a * 16 + 9];
  if (tubeRun) {
    const s = z0 - a - 1,
      rings = Math.floor(cnt / s),
      capped = cnt - rings * s === 1;
    if (s < 3 || s > 16 || rings < 2 || cnt - rings * s > 1) return;
    for (let k = 0; k < rings; k++) {
      let x = 0,
        y = 0,
        z = 0;
      const o = (a + k * s) * 8;
      for (let i = 0; i < s; i++) {
        x += F[o + i * 8];
        y += F[o + i * 8 + 1];
        z += F[o + i * 8 + 2];
      }
      x /= s;
      y /= s;
      z /= s;
      let r = 0;
      for (let i = 0; i < s; i++) r += Math.hypot(F[o + i * 8] - x, F[o + i * 8 + 1] - y, F[o + i * 8 + 2] - z);
      C3[k * 4] = x;
      C3[k * 4 + 1] = y;
      C3[k * 4 + 2] = z;
      C3[k * 4 + 3] = r / s;
    }
    const e = (rings - 1) * 4;
    D1[rings - 1] = capped ? Math.hypot(F[b * 8] - C3[e], F[b * 8 + 1] - C3[e + 1], F[b * 8 + 2] - C3[e + 2]) : 0;
    for (let k = rings - 2; k >= 0; k--)
      D1[k] =
        D1[k + 1] + Math.hypot(C3[k * 4] - C3[k * 4 + 4], C3[k * 4 + 1] - C3[k * 4 + 5], C3[k * 4 + 2] - C3[k * 4 + 6]);
    const branch = S[a * 32 + 15] > 0,
      growing = U[b * 32 + 21] > 0;
    const len = D1[0],
      reach = Math.min(REACH, Math.max(0.03, len * 1.25));
    for (let k = 0; k < rings; k++) {
      const yv = growing ? q8(1 - D1[k] / reach) : 0;
      const last = k === rings - 1 && capped ? s + 1 : s;
      for (let i = 0; i < last; i++) {
        const o = (a + k * s + i) * 32;
        U[o + 31] = i === s ? (growing ? 255 : 0) : yv;
        if (branch) S[o + 27] = s8(C3[k * 4 + 3] / RMAX);
      }
    }
    return;
  }
  if (y0 === a + 2 && z0 === a + 3) {
    for (let i = a; i <= b; i++) U[i * 32 + 31] = 255;
    return;
  }
  const pole = x0 === a && y0 === a + 2 && z0 === a + 1;
  let w = Math.abs(z0 - y0);
  if (pole) {
    let k = t0;
    while (k < t1 && I[k] === a) k += 3;
    if (k >= t1) return;
    w = Math.max(I[k], I[k + 1], I[k + 2]) - a - 2;
  }
  const first = pole ? a + 1 : a,
    rows = Math.floor((b - first + 1) / w);
  if (w < 3 || rows < 2) return;
  const id = (r, c) => first + r * w + c;
  const solid = form === 'table';
  let even = 0;
  if (solid)
    for (let c = 0; c < w; c++) {
      let f = rows - 1;
      {
        let best = -1;
        for (let r = 0; r < rows; r++) {
          const o = id(r, c) * 8,
            ex = F[o] - F[a * 8],
            ey = F[o + 1] - F[a * 8 + 1],
            ez = F[o + 2] - F[a * 8 + 2];
          const h = ex * site.ax + ey * site.ay + ez * site.az,
            d = ex * ex + ey * ey + ez * ez - h * h;
          if (d > best) {
            best = d;
            f = r;
          }
        }
      }
      even += f;
    }
  const fe = Math.round(even / w);
  for (let c = 0; c < w; c++) {
    const f = solid ? fe : rows - 1,
      front = id(f, c);
    let len = pole ? dist(F, a, id(0, c)) : 0;
    for (let r = 0; r < f; r++) {
      D1[r] = dist(F, id(r, c), id(r + 1, c));
      len += D1[r];
    }
    const reach = Math.min(REACH, Math.max(0.06, solid ? len : len * 0.8));
    let d = 0,
      late = mode > 0 || U[front * 32 + 21] > 0;
    U[front * 32 + 31] = late ? 255 : 0;
    for (let r = f - 1; r >= 0; r--) {
      d += D1[r];
      U[id(r, c) * 32 + 31] = late ? q8(1 - d / reach) : 0;
    }
    if (pole) U[a * 32 + 31] = late ? q8(1 - len / reach) : 0;
    d = 0;
    for (let r = f + 1; r < rows; r++) {
      d += dist(F, id(r - 1, c), id(r, c));
      U[id(r, c) * 32 + 31] = late ? q8(1 - d / reach) : 0;
    }
  }
}

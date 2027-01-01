//
//
//
import { rand, sat } from './rutil.js';
import { noiseTile } from './grid.js';
import { cragLayer } from './crag.js';
import { turfLayers } from './turf.js';
import { floorTiles, FLOOR_LAYERS } from '../floortiles.js';

const N = 512,
  M = N - 1,
  NN = N * N;

function wrapBlur(a, r, n = N) {
  const m = n - 1,
    t = new Float32Array(n * n),
    o = new Float32Array(n * n),
    w = 1 / (2 * r + 1),
    acc = new Float64Array(n);
  for (let j = 0; j < n; j++) {
    let s = 0;
    for (let k = -r; k <= r; k++) s += a[j * n + (k & m)];
    for (let i = 0; i < n; i++) {
      t[j * n + i] = s * w;
      s += a[j * n + ((i + r + 1) & m)] - a[j * n + ((i - r) & m)];
    }
  }
  for (let k = -r; k <= r; k++) for (let i = 0; i < n; i++) acc[i] += t[(k & m) * n + i];
  for (let j = 0; j < n; j++) {
    const p = ((j + r + 1) & m) * n,
      q = ((j - r) & m) * n;
    for (let i = 0; i < n; i++) {
      o[j * n + i] = acc[i] * w;
      acc[i] += t[p + i] - t[q + i];
    }
  }
  return o;
}
function norm(a) {
  let s = 0,
    s2 = 0;
  for (let k = 0; k < a.length; k++) {
    s += a[k];
    s2 += a[k] * a[k];
  }
  const mu = s / a.length,
    sd = Math.sqrt(s2 / a.length - mu * mu) || 1;
  for (let k = 0; k < a.length; k++) a[k] = (a[k] - mu) / sd;
  return a;
}
const e8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);

//
function pack(out, layer, h, aux, rms, hs = 0.2, ho = 0.5) {
  const gx = new Float32Array(NN),
    gy = new Float32Array(NN);
  let s = 0;
  for (let j = 0; j < N; j++) {
    const r = j * N,
      u = ((j - 1) & M) * N,
      d = ((j + 1) & M) * N;
    for (let i = 0; i < N; i++) {
      const k = r + i,
        a = h[r + ((i + 1) & M)] - h[r + ((i - 1) & M)],
        b = h[d + i] - h[u + i];
      gx[k] = a;
      gy[k] = b;
      s += a * a + b * b;
    }
  }
  const g = (0.5 * rms) / Math.sqrt(s / (2 * NN));
  for (let k = 0, o = layer * NN * 4; k < NN; k++, o += 4) {
    out[o] = e8(0.5 + gx[k] * g);
    out[o + 1] = e8(0.5 + gy[k] * g);
    out[o + 2] = e8(ho + hs * h[k]);
    out[o + 3] = e8(aux[k]);
  }
}

function upWrap(S) {
  const n = 256,
    m = 255,
    o = new Float32Array(NN);
  for (let j = 0; j < N; j++) {
    const r0 = (j >> 1) * n,
      r1 = (((j >> 1) + 1) & m) * n,
      v = (j & 1) * 0.5;
    for (let i = 0; i < n; i++) {
      const i1 = (i + 1) & m,
        a = S[r0 + i] + (S[r1 + i] - S[r0 + i]) * v,
        b = S[r0 + i1] + (S[r1 + i1] - S[r0 + i1]) * v;
      o[j * N + i * 2] = a;
      o[j * N + i * 2 + 1] = 0.5 * (a + b);
    }
  }
  return o;
}

//
function cragTile(R, count, size, n = N) {
  const m = n - 1,
    h = new Float32Array(n * n).fill(-1e3),
    id = new Float32Array(n * n).fill(0.5);
  const P = new Float64Array(10);
  for (let c = 0; c < count; c++) {
    const cx = R() * n,
      cy = R() * n,
      r = size * (0.5 + R()),
      top = r * (0.3 + 0.7 * R()),
      a0 = R() * 6.283,
      K = 3 + ((R() * 3) | 0),
      t = R();
    const asp = 0.6 + 0.8 * R();
    for (let q = 0; q < K; q++) {
      const a = a0 + ((q + 0.6 * (R() - 0.5)) * 6.283) / K,
        s = 0.5 + 0.9 * R();
      P[q * 2] = Math.cos(a) * s * asp;
      P[q * 2 + 1] = (Math.sin(a) * s) / asp;
    }
    const tiltx = (R() - 0.5) * 0.5,
      tilty = (R() - 0.5) * 0.5,
      cap = top * (0.6 + 0.4 * R());
    const rad = Math.ceil(r * 1.2);
    for (let v = -rad; v <= rad; v++)
      for (let u = -rad; u <= rad; u++) {
        let d = 0;
        for (let q = 0; q < K; q++) {
          const e = P[q * 2] * u + P[q * 2 + 1] * v;
          if (e > d) d = e;
        }
        let y = top - d;
        const cp = cap + tiltx * u + tilty * v;
        if (cp < y) y = cp;
        const k = (((cy | 0) + v) & m) * n + (((cx | 0) + u) & m);
        if (y > h[k]) {
          h[k] = y;
          id[k] = t;
        }
      }
  }
  for (let k = 0; k < n * n; k++) if (h[k] < -size * 0.3) h[k] = -size * 0.3;
  return { h, id };
}

//
function facets(R, P, Q, amp, n = N) {
  const X = new Float32Array(P * Q),
    Y = new Float32Array(P * Q),
    V = new Float32Array(P * Q),
    out = new Float32Array(n * n);
  for (let k = 0; k < P * Q; k++) {
    X[k] = 0.8 * (R() - 0.5);
    Y[k] = 0.8 * (R() - 0.5);
    V[k] = amp * (R() - 0.5);
  }
  const sx = n / P,
    sy = n / Q,
    m = n - 1;
  const pt = (i, j) => {
    const k = ((j + Q) % Q) * P + ((i + P) % P);
    return [(i + X[k]) * sx, (j + Y[k]) * sy, V[k]];
  };
  const tri = (a, b, c) => {
    const bx = b[0] - a[0],
      by = b[1] - a[1],
      cx = c[0] - a[0],
      cy = c[1] - a[1],
      inv = 1 / (bx * cy - by * cx);
    const i0 = Math.ceil(Math.min(a[0], b[0], c[0])),
      i1 = Math.floor(Math.max(a[0], b[0], c[0])),
      j0 = Math.ceil(Math.min(a[1], b[1], c[1])),
      j1 = Math.floor(Math.max(a[1], b[1], c[1]));
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const px = i - a[0],
          py = j - a[1],
          u = (px * cy - py * cx) * inv,
          v = (bx * py - by * px) * inv;
        if (u >= -1e-4 && v >= -1e-4 && u + v <= 1.0001)
          out[(j & m) * n + (i & m)] = a[2] + (b[2] - a[2]) * u + (c[2] - a[2]) * v;
      }
  };
  for (let j = -1; j <= Q; j++)
    for (let i = -1; i <= P; i++) {
      const a = pt(i, j),
        b = pt(i + 1, j),
        c = pt(i, j + 1),
        d = pt(i + 1, j + 1);
      if (R() < 0.5) {
        tri(a, b, d);
        tri(a, d, c);
      } else {
        tri(a, b, c);
        tri(b, d, c);
      }
    }
  return out;
}

//
function packRel(out, layer, h, aux, rms, r) {
  pack(out, layer, h, aux, rms);
  const b = wrapBlur(h, r),
    d = new Float32Array(NN);
  for (let k = 0; k < NN; k++) d[k] = h[k] - 0.7 * b[k];
  norm(d);
  for (let k = 0, o = layer * NN * 4 + 2; k < NN; k++, o += 4) out[o] = e8(0.5 + 0.2 * d[k]);
}

export function makeDetail(seed, a, b) {
  const R = rand(seed + 404);
  const c = noiseTile(seed + 23, N, 4, 3, 0.5);
  const out = new Uint8Array(NN * 4 * (11 + FLOOR_LAYERS));
  //
  const steps = [1, 2, 3, 4, 6, 8, 11, 15, 20, 27];
  cragLayer(
    R,
    N,
    out,
    0,
    2,
    c.a,
    wrapBlur,
    [
      [10, 5, 0.1, 0.8, 0.5],
      [20, 10, -0.15, 1.0, 0.65],
      [40, 20, 0.2, 1.3, 0.7],
      [80, 40, 0, 2, 0.6],
    ],
    steps,
  );
  //
  const h1 = new Float32Array(NN),
    x1 = new Float32Array(NN).fill(0.5);
  for (let q = 0; q < 9000; q++) {
    const cx = R() * N,
      cy = R() * N,
      ci = cx | 0,
      cj = cy | 0;
    const cl = c.a[cj * N + ci];
    if (R() > 0.85 + 0.25 * cl) continue;
    const r = 4 + 3.5 * R() * R(),
      ht = 0.6 + 0.3 * R() + 0.12 * cl,
      ri = Math.ceil(r);
    const id = sat(0.5 + 0.18 * c.a[((cj + 170) & M) * N + ((ci + 90) & M)] + 0.25 * (R() - 0.5));
    for (let v = -ri; v <= ri; v++)
      for (let u = -ri; u <= ri; u++) {
        const dx = ci + u - cx,
          dy = cj + v - cy,
          d2 = (dx * dx + dy * dy) / (r * r);
        if (d2 >= 1) continue;
        const k = ((cj + v) & M) * N + ((ci + u) & M),
          val = ht * (1 - Math.sqrt(d2) * 0.85);
        if (val > h1[k]) {
          h1[k] = val;
          x1[k] = id;
        }
      }
  }
  pack(out, 1, wrapBlur(wrapBlur(h1, 1), 1), x1, 0.3, 1, 0);
  //
  const h3 = new Float32Array(NN),
    x3 = new Float32Array(NN);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const k = j * N + i,
        t = i * N + j;
      h3[k] = 0.8 * b.a[t] + 0.6 * a.a[t];
      x3[k] = 0.5 + 0.2 * (c.a[t] * 0.8 + b.a[k] * 0.5);
    }
  pack(out, 3, h3, x3, 0.35);
  //
  const O = cragTile(R, 110, 30, 256),
    O2 = facets(R, 32, 32, 10);
  const o1 = upWrap(O.h),
    oi = upWrap(O.id);
  const h4 = new Float32Array(NN),
    x4 = new Float32Array(NN);
  for (let k = 0; k < NN; k++) {
    h4[k] = o1[k] + O2[k] + 1.5 * b.a[k];
    x4[k] = 0.5 + 0.4 * (oi[k] - 0.5) + 0.1 * c.a[k];
  }
  packRel(out, 4, h4, x4, 0.5, 20);
  //
  const G1 = cragTile(R, 900, 16),
    G2 = cragTile(R, 2600, 7),
    h5 = new Float32Array(NN),
    x5 = new Float32Array(NN);
  for (let k = 0; k < NN; k++) {
    const big = G1.h[k] + 6 * b.a[k] > G2.h[k] + 6;
    h5[k] = Math.max(G1.h[k] + 4 * b.a[k] - 6, G2.h[k]);
    x5[k] = big ? G1.id[k] : G2.id[k];
  }
  packRel(out, 5, norm(h5), x5, 0.55, 8);
  //
  const h6 = new Float32Array(NN),
    x6 = new Float32Array(NN);
  for (let k = 0; k < NN; k++) {
    h6[k] = 0.8 * b.a[k];
    x6[k] = 0.5 + 0.2 * a.a[k];
  }
  for (let q = 0; q < 260; q++) {
    const cx = R() * N,
      cy = R() * N,
      r = 8 + 22 * R(),
      t = R();
    for (let sI = 0; sI < 110; sI++) {
      const an = R() * 6.283,
        len = r * (0.5 + R()),
        ca = Math.cos(an),
        sa = Math.sin(an),
        hh = 1.2 + R();
      for (let d = 0; d < len; d += 0.7) {
        const k = (((cy + sa * d + N) | 0) & M) * N + (((cx + ca * d + N) | 0) & M);
        const y = hh * (1 - d / len) * 2;
        if (y > h6[k]) {
          h6[k] = y;
          x6[k] = t;
        }
      }
    }
  }
  pack(out, 6, norm(wrapBlur(h6, 1)), x6, 0.4);
  //
  const f7 = facets(R, 6, 14, 5),
    f8 = facets(R, 16, 32, 2.2),
    f9 = cragTile(R, 160, 34, 256),
    o9 = upWrap(f9.h),
    i9 = upWrap(f9.id),
    h7 = new Float32Array(NN),
    x7 = new Float32Array(NN);
  for (let k = 0; k < NN; k++) {
    h7[k] = f7[k] + f8[k] + 0.12 * o9[k] + 0.8 * b.a[k];
    x7[k] = 0.5 + 0.3 * (i9[k] - 0.5) + 0.2 * c.a[k];
  }
  packRel(out, 7, h7, x7, 0.5, 24);
  //
  turfLayers(seed, N, out, 8, 9, 10, a.a, b.a, c.a, wrapBlur);
  floorTiles(seed, N, out, 11, a.a, b.a, c.a, wrapBlur);
  return { size: N, layers: 11 + FLOOR_LAYERS, px: out };
}

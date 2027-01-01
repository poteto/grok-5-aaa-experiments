//
import { SUN_DIR } from './frame.js';

//
export const CRAG_FRAMES = [
  [
    [1, 0, 0],
    [0, 0.8, -0.6],
  ],
  [
    [1, 0, 0],
    [0, 0.8, 0.6],
  ],
  [
    [0, 0, 1],
    [-0.6, 0.8, 0],
  ],
  [
    [0, 0, 1],
    [0.6, 0.8, 0],
  ],
];
export const CRAG_SLOPE = 1.6; //
export const CRAG_HOR = 2.5; //

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

//
//
function shards(R, n, P, Q, strike, spread, out, id, amp) {
  const m = n - 1,
    sx = n / P,
    sy = n / Q,
    A = new Float64Array(4),
    B = new Float64Array(4),
    angs = new Float64Array(4);
  out.fill(-1e3);
  for (let cj = 0; cj < Q; cj++)
    for (let ci = 0; ci < P; ci++) {
      const cx = ((ci + R()) * sx) | 0,
        cy = ((cj + R()) * sy) | 0;
      const size = 0.7 + 0.8 * R(),
        top = amp * sx * (0.2 + 0.9 * R()),
        t = R();
      const a0 = strike + (R() - 0.5) * spread;
      const asp = sy / sx;
      //
      const a1 = a0 + 1.2 + 0.7 * R();
      angs[0] = a0;
      angs[1] = a0 + Math.PI + 0.5 * (R() - 0.5);
      angs[2] = a1;
      angs[3] = a1 + Math.PI + 0.5 * (R() - 0.5);
      for (let q = 0; q < 4; q++) {
        const s = (amp * (0.7 + 1.0 * R())) / size;
        const c = Math.cos(angs[q]),
          d = Math.sin(angs[q]) / asp;
        A[q] = c * s;
        B[q] = d * s;
      }
      const cap = top - amp * sx * 0.5 * R() * R();
      const ca = (R() - 0.5) * 0.8 * amp,
        cb = (R() - 0.5) * 0.8 * amp;
      const depth = top + amp * sx * 0.8;
      const ru = Math.min(Math.ceil(depth / ((amp * 0.7) / size)), Math.ceil(sx * 1.6)),
        rv = Math.min(Math.ceil(ru * asp), Math.ceil(sy * 1.6));
      const a0x = A[0],
        a1x = A[1],
        a2x = A[2],
        a3x = A[3],
        b0 = B[0],
        b1 = B[1],
        b2 = B[2],
        b3 = B[3];
      for (let v = -rv; v <= rv; v++) {
        const r = ((cy + v) & m) * n;
        let y0 = top - b0 * v + a0x * ru,
          y1 = top - b1 * v + a1x * ru,
          y2 = top - b2 * v + a2x * ru,
          y3 = top - b3 * v + a3x * ru,
          y4 = cap + cb * v - ca * ru;
        for (let u = cx - ru, ue = cx + ru; u <= ue; u++, y0 -= a0x, y1 -= a1x, y2 -= a2x, y3 -= a3x, y4 += ca) {
          let y = y0 < y1 ? y0 : y1;
          if (y2 < y) y = y2;
          if (y3 < y) y = y3;
          if (y4 < y) y = y4;
          const k = r + (u & m);
          if (y > out[k]) {
            out[k] = y;
            if (id) id[k] = t;
          }
        }
      }
    }
  const fl = -amp * sx * 0.8;
  for (let k = 0; k < n * n; k++) if (out[k] < fl) out[k] = fl;
  return out;
}

//
function horizon(h, n, du, dv, steps) {
  const m = n - 1,
    S = steps.length,
    ox = new Int32Array(S),
    oy = new Int32Array(S),
    inv = new Float32Array(S),
    out = new Float32Array(n * n);
  for (let s = 0; s < S; s++) {
    ox[s] = Math.round(du * steps[s]);
    oy[s] = Math.round(dv * steps[s]);
    inv[s] = 1 / Math.max(1, Math.hypot(ox[s], oy[s]));
  }
  let P = 1;
  for (let s = 0; s < S; s++) P = Math.max(P, Math.abs(ox[s]), Math.abs(oy[s]));
  const W = n + 2 * P,
    pad = new Float32Array(W * W),
    off = new Int32Array(S);
  for (let j = 0; j < W; j++) {
    const r = ((j - P) & m) * n;
    for (let i = 0; i < W; i++) pad[j * W + i] = h[r + ((i - P) & m)];
  }
  for (let s = 0; s < S; s++) off[s] = oy[s] * W + ox[s];
  for (let j = 0; j < n; j++)
    for (let i = 0, c = (j + P) * W + P, k = j * n; i < n; i++, c++, k++) {
      const h0 = pad[c];
      let mx = 0;
      for (let s = 0; s < S; s++) {
        const t = (pad[c + off[s]] - h0) * inv[s];
        if (t > mx) mx = t;
      }
      out[k] = mx;
    }
  return out;
}

const e8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);

//
export function cragLayer(R, n, out, L, LH, tone, blur, octs, steps) {
  const NN = n * n,
    m = n - 1,
    h = new Float32Array(NN),
    tmp = new Float32Array(NN),
    id = new Float32Array(NN).fill(0.5),
    id2 = new Float32Array(NN).fill(0.5);
  octs.forEach(([P, Q, strike, spread, amp], o) => {
    shards(R, n, P, Q, strike, spread, tmp, o === 0 ? id : o === 1 ? id2 : null, amp);
    //
    if (o < 2) for (let k = 0; k < NN; k++) h[k] += tmp[k];
    else
      for (let k = 0; k < NN; k++) {
        const w = 0.9 + 0.35 * tone[(k + 70001) & (NN - 1)] + 0.5 * (id[k] - 0.5);
        h[k] += tmp[k] * (w < 0.4 ? 0.4 : w > 1.5 ? 1.5 : w);
      }
  });
  const b1 = blur(h, 10, n),
    b2 = blur(h, 3, n);
  let s2 = 0;
  for (let k = 0; k < NN; k++) {
    const d = h[k] - b1[k];
    s2 += d * d;
  }
  const rs = 0.2 / Math.sqrt(s2 / NN),
    gs = 0.25 / CRAG_SLOPE;
  for (let j = 0; j < n; j++) {
    const r = j * n,
      u = ((j - 1) & m) * n,
      d = ((j + 1) & m) * n;
    for (let i = 0; i < n; i++) {
      const k = r + i,
        o = (L * NN + k) * 4;
      out[o] = e8(0.5 + (h[r + ((i + 1) & m)] - h[r + ((i - 1) & m)]) * gs);
      out[o + 1] = e8(0.5 + (h[d + i] - h[u + i]) * gs);
      const rel = (h[k] - b1[k] + 0.8 * (h[k] - b2[k])) * rs * 0.8;
      out[o + 2] = e8(0.5 + rel);
      out[o + 3] = e8(0.5 + 0.28 * (id[k] - 0.5) + 0.2 * (id2[k] - 0.5) + 0.12 * tone[k]);
    }
  }
  CRAG_FRAMES.forEach(([T, V], c) => {
    const a = dot(SUN_DIR, T),
      b = dot(SUN_DIR, V),
      l = Math.hypot(a, b);
    const H = horizon(h, n, a / l, b / l, steps);
    for (let k = 0, o = LH * NN * 4 + c; k < NN; k++, o += 4) out[o] = e8(H[k] / CRAG_HOR);
  });
}

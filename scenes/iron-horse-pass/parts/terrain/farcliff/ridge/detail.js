import { rand, sat, clamp } from '../../range/rutil.js';
import { noiseTile } from '../../range/grid.js';
import { tiles } from './tiles.js';
export const DETAIL_N = 512;
export function detailTile(seed = 5) {
  const N = DETAIL_N,
    NN = N * N,
    M = N - 1,
    R = rand(seed),
    T = tiles(),
    rr = (a, b) => a + (b - a) * R();
  const at = (i, j) => (j & M) * N + (i & M);
  const nz = (i, j, o) => T.a[(((j >> 1) + o) & 255) * 256 + (((i >> 1) + o * 3) & 255)];
  const dir = () => {
    const r0 = R();
    return (r0 < 0.5 ? 1.5708 : r0 < 0.72 ? 0.95 : r0 < 0.9 ? 0.25 : -0.75) + rr(-0.2, 0.2);
  };
  const facets = (H, Tn, P, Q, amp, tilt, tone, gate) => {
    const sx = N / P,
      sy = N / Q,
      C = [];
    for (let c = 0; c < P * Q; c++)
      C.push([
        ((c % P) + 0.1 + 0.8 * R()) * sx,
        (((c / P) | 0) + 0.1 + 0.8 * R()) * sy,
        rr(-1, 1) * amp,
        rr(-1, 1) * tilt,
        rr(-0.7, 0.7) * tilt,
        rr(-1, 1) * tone,
        rr(0, 0.3) * sx,
        rr(-0.5, 0.5),
      ]);
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const g = gate(i, j);
        if (g <= 0) continue;
        const k = j * N + i,
          ci = Math.floor(i / sx),
          cj = Math.floor(j / sy);
        let best = 1e9,
          B = null,
          bx = 0,
          by = 0;
        for (let b = -1; b <= 1; b++)
          for (let a = -1; a <= 1; a++) {
            const u = ci + a,
              v = cj + b,
              uu = ((u % P) + P) % P,
              vv = ((v % Q) + Q) % Q,
              c = C[vv * P + uu];
            const dx = i - (c[0] + (u - uu) * sx),
              dy = j - (c[1] + (v - vv) * sy),
              ey = (dy * sx) / sy;
            const d =
              Math.max(Math.abs(dx + c[7] * ey * 0.5), Math.abs(ey + 0.3 * dx), (Math.abs(dx) + Math.abs(ey)) * 0.72) -
              c[6];
            if (d < best) {
              best = d;
              B = c;
              bx = dx;
              by = dy;
            }
          }
        H[k] += (B[2] + B[3] * bx + B[4] * by) * g;
        if (Tn) Tn[k] += B[5] * g;
      }
  };
  const step = (H, cx, cy, len, h, w, an = dir()) => {
    const ux = Math.cos(an),
      uy = Math.sin(an),
      sg = R() < 0.5 ? 1 : -1,
      r = Math.ceil(len / 2 + w),
      t0 = rr(0.1, 0.4),
      kink = rr(-0.2, 0.2);
    for (let y = -r; y <= r; y++)
      for (let x = -r; x <= r; x++) {
        const s = (x * ux + y * uy) / len + 0.5;
        if (s <= 0 || s >= 1) continue;
        const d = (-x * uy + y * ux - (s > 0.5 ? kink * (s - 0.5) * len : 0)) * sg;
        if (d < -2 || d > w) continue;
        const e = Math.min(1, s / t0, (1 - s) / 0.3);
        H[at(cx + x, cy + y)] += h * e * Math.min(1, (d + 2) / 3) * (1 - Math.max(0, d) / w);
      }
  };
  const flake = (H, Tn, cx, cy, w, h, dep, tn) => {
    const P = [],
      n = 5 + ((R() * 2) | 0),
      rot = rr(0, 1.2),
      tl = rr(-0.15, 0.15);
    for (let i = 0; i < n; i++) {
      const a = rot + ((i + rr(-0.25, 0.25)) / n) * 6.2832,
        nx = Math.cos(a),
        ny = Math.sin(a),
        r = (1 / Math.hypot(nx / w, ny / h)) * rr(0.75, 1.05);
      P.push(nx, ny, r, ny > -0.3 || R() < 0.3 ? 0.6 : 1.5 / r);
    }
    const rx = Math.ceil(w * 1.3),
      ry = Math.ceil(h * 1.3);
    for (let y = -ry; y <= ry; y++)
      for (let x = -rx; x <= rx; x++) {
        let m = 1;
        for (let q = 0; q < P.length; q += 4) {
          const e = (P[q + 2] - P[q] * x - P[q + 1] * y) * P[q + 3];
          if (e < m) {
            m = e;
            if (m <= 0) break;
          }
        }
        if (m > 0) {
          const k = at(cx + x, cy + y);
          H[k] -= (dep + tl * x) * m;
          if (Tn) Tn[k] += tn * m;
        }
      }
  };
  const crack = (H, cx, cy, len, w, dep) => {
    let an = dir(),
      x = cx,
      y = cy;
    const r = Math.ceil(w);
    for (let t = 0; t < len; t++) {
      if (R() < 0.03) an += rr(-0.6, 0.6);
      x += Math.cos(an);
      y += Math.sin(an);
      const e = Math.min(1, t / 8, (len - t) / 12);
      for (let b = -r; b <= r; b++)
        for (let a = -r; a <= r; a++) {
          const d = Math.hypot(a, b) / w;
          if (d < 1) {
            const k = at(Math.round(x) + a, Math.round(y) + b);
            H[k] = Math.max(H[k], dep * e * (1 - d));
          }
        }
    }
  };
  const light = (H, Ck, gain) => {
    const L = new Float32Array(NN);
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const k = j * N + i,
          h0 = H[k],
          gx = (H[at(i + 1, j)] - H[at(i - 1, j)]) / 2,
          gy = (H[at(i, j + 1)] - H[at(i, j - 1)]) / 2;
        let sh = 0;
        for (let s = 1; s <= 12; s += s < 4 ? 1 : 2) {
          const c = (H[at(i + s, j + ((s * 0.3) | 0))] - h0) / s - 0.9;
          if (c > sh) sh = c;
        }
        L[k] = clamp(-(gx * 0.95 + gy * 0.3) * gain, -1.2, 1.2) - 0.9 * sat(sh * 3) - (Ck ? Ck[k] : 0);
      }
    return L;
  };
  const norm = (A) => {
    let m = 0,
      s = 0;
    for (let k = 0; k < NN; k++) m += A[k];
    m /= NN;
    for (let k = 0; k < NN; k++) s += (A[k] - m) ** 2;
    s = Math.sqrt(s / NN) || 1;
    for (let k = 0; k < NN; k++) A[k] = (A[k] - m) / s;
    return A;
  };
  const Hb = new Float32Array(NN),
    Cb = new Float32Array(NN),
    Tn = new Float32Array(NN);
  const gA = noiseTile(41, N, 4, 2, 0.5).a,
    gB = noiseTile(42, N, 6, 2, 0.5).a;
  const coarse = (i, j) => sat(0.5 + 1.6 * gA[at(i, j)]),
    mid = (i, j) => sat(0.5 + 1.6 * gB[at(i, j)]);
  facets(Hb, Tn, 7, 4, 6, 0.3, 0.5, (i, j) => 0.2 + 0.9 * coarse(i, j));
  facets(Hb, Tn, 13, 7, 3.5, 0.35, 0.5, (i, j) => 0.15 + 0.9 * mid(i, j) * (1.1 - 0.6 * coarse(i, j)));
  facets(Hb, Tn, 30, 18, 1.8, 0.45, 0.4, (i, j) => 0.15 + 1.0 * (1 - coarse(i, j)) * (1.1 - 0.6 * mid(i, j)));
  for (let n = 0; n < 220; n++) {
    const len = 15 + 110 * R() ** 2;
    step(Hb, (R() * N) | 0, (R() * N) | 0, len, 1 + len * rr(0.05, 0.1), Math.max(6, len * 0.3));
  }
  for (let n = 0; n < 60; n++) crack(Cb, R() * N, R() * N, 20 + 120 * R() ** 1.5, rr(1.2, 3.2), rr(0.6, 1.2));
  const Lb = norm(light(Hb, Cb, 2.2));
  const Hc = new Float32Array(NN),
    Cc = new Float32Array(NN),
    Tc = new Float32Array(NN);
  const clus = (i, j) => sat(0.45 + 0.8 * nz(i, j, 150));
  const spot = () => {
    for (;;) {
      const i = (R() * N) | 0,
        j = (R() * N) | 0;
      if (R() < 0.25 + clus(i, j)) return [i, j];
    }
  };
  facets(Hc, null, 20, 12, 0.8, 0.14, 0, (i, j) => 0.15 + 0.85 * clus(i, j));
  facets(Hc, null, 48, 32, 0.4, 0.18, 0, (i, j) => 0.3 + 0.7 * clus(i, j));
  for (let n = 0; n < 420; n++) {
    const [x, y] = spot(),
      w = 3 + 12 * R() ** 2.2;
    flake(Hc, Tc, x, y, w, w * rr(1.2, 2.4), 0.8 + w * rr(0.12, 0.3), rr(-0.3, 0.8));
  }
  for (let n = 0; n < 400; n++) {
    const [x, y] = spot(),
      len = 12 + 70 * R() ** 2;
    step(Hc, x, y, len, 0.8 + len * rr(0.03, 0.07), Math.max(4, len * 0.25));
  }
  for (let n = 0; n < 90; n++) {
    const [x, y] = spot();
    crack(Cc, x, y, 20 + 110 * R() ** 2, rr(1.3, 2.6), rr(0.6, 1.3));
  }
  const g1 = noiseTile(31, N, 128, 2, 0.6).a;
  for (let k = 0; k < NN; k++) Hc[k] += 0.15 * g1[k];
  const Lc = norm(light(Hc, Cc, 2.5));
  for (let k = 0; k < NN; k++) {
    const v = Lc[k];
    Lc[k] = Math.sign(v) * Math.pow(Math.abs(v), 1.25);
  }
  norm(Lc);
  for (let k = 0; k < NN; k++) Tn[k] = Tn[k] * 0.5 + Tc[k] + 0.3 * g1[k];
  norm(Tn);
  const Fi = new Float32Array(NN),
    f1 = noiseTile(34, N, 64, 2, 0.5, 16).a;
  for (let k = 0; k < NN; k++) Fi[k] = 0.4 * Math.tanh(2 * f1[k]);
  for (let n = 0; n < 500; n++) {
    const [cx, cy] = spot(),
      len = rr(30, 220),
      w = rr(1.2, 4),
      s = rr(0.5, 1.4) * (R() < 0.65 ? -1 : 0.8);
    for (let t = 0; t < len; t++) {
      const e = Math.min(1, t / 6) * (1 - (t / len) ** 2),
        hw = w * (1 - (0.5 * t) / len);
      for (let a = -Math.ceil(hw); a <= hw; a++) Fi[at(cx + a, cy - t)] += s * e * sat(hw - Math.abs(a) + 0.5);
    }
  }
  norm(Fi);
  const out = new Uint8Array(NN * 4),
    e8 = (v) => {
      v = 0.5 + v * 0.16;
      return v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0;
    };
  for (let k = 0; k < NN; k++) {
    const o = k * 4;
    out[o] = e8(Lb[k]);
    out[o + 1] = e8(Lc[k]);
    out[o + 2] = e8(Tn[k]);
    out[o + 3] = e8(Fi[k]);
  }
  return out;
}

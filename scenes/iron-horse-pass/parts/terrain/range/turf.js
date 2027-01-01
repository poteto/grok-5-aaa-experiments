//
//
import { SUN_DIR } from '../../../world/sun.js';
import { rand, sat, sstep } from './rutil.js';

export const TURF_SLOPE = 2.0,
  TURF_TOP = 16;
const e8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);

function centred(src, sd) {
  let s = 0,
    s2 = 0;
  const n = src.length;
  for (let k = 0; k < n; k++) {
    s += src[k];
    s2 += src[k] * src[k];
  }
  const mu = s / n,
    g = sd / Math.sqrt(s2 / n - mu * mu);
  for (let k = 0; k < n; k++) src[k] = 0.5 + (src[k] - mu) * g;
}

function fibre(R, N, H, tone, count, len, tall, lean) {
  const M = N - 1;
  for (let s = 0; s < count; s++) {
    const cx = R() * N,
      cy = R() * N,
      an = R() < 0.25 ? lean + (R() - 0.5) * 2 : R() * 6.283,
      L = len * (0.5 + R()),
      ca = Math.cos(an),
      sa = Math.sin(an),
      t = R(),
      hh = tall * R();
    for (let d = 0; d < L; d += 0.8) {
      const k = (((cy + sa * d + N) | 0) & M) * N + (((cx + ca * d + N) | 0) & M);
      H[k] += hh * (1 - d / L) * 0.5;
      tone[k] = tone[k] * 0.4 + t * 0.6;
    }
  }
}

//
//
export function turfLayers(seed, N, out, L0, L1, LF, a, b, c, blur) {
  const M = N - 1,
    NN = N * N,
    R = rand(seed + 616);
  const H = new Float32Array(NN),
    tone = new Float32Array(NN),
    stone = new Float32Array(NN),
    shrub = new Float32Array(NN);
  const at = (i, j) => (j & M) * N + (i & M);
  for (let k = 0; k < NN; k++) {
    H[k] = 1.5 + 1.0 * b[k];
    tone[k] = 0.35;
  }
  fibre(R, N, H, tone, 6000, 8, 1.5, 0.7);
  //
  for (let q = 0; q < 2600; q++) {
    const cx = R() * N,
      cy = R() * N,
      k0 = at(cx | 0, cy | 0);
    if (R() > 0.75 + 0.3 * c[k0] + 0.2 * b[k0]) continue;
    const r = 5 + 13 * R() * R(),
      ht = 3 + r * (0.3 + 0.4 * R()) + 1.5 * c[k0],
      t = sat(0.55 + 0.5 * (R() - 0.5) + 0.18 * a[k0]);
    const lean = R() * 6.283,
      lx = Math.cos(lean) * 0.25,
      ly = Math.sin(lean) * 0.25,
      E = Math.ceil(r * 0.8),
      base = Math.max(0, b[k0]);
    for (let v = -E; v <= E; v++)
      for (let u = -E; u <= E; u++) {
        const d = Math.hypot(u, v) / (r * 0.8);
        if (d >= 1) continue;
        const k = at((cx | 0) + u, (cy | 0) + v),
          y = base + ht * 0.55 * (1 - d * d);
        if (y > H[k]) {
          H[k] = y;
          tone[k] = t * 0.8;
        }
      }
    const nb = 40 + ((r * 8) | 0);
    for (let s = 0; s < nb; s++) {
      const an = R() * 6.283,
        len = r * (0.4 + 1.1 * R()),
        ca = Math.cos(an) + lx,
        sa = Math.sin(an) + ly,
        hh = ht * (0.7 + 0.5 * R()),
        bt = sat(t + 0.4 * (R() - 0.4));
      const ox = cx + (R() - 0.5) * r * 0.6 + N,
        oy = cy + (R() - 0.5) * r * 0.6 + N;
      for (let d = 0; d < len; d += 0.8) {
        const f = d / len,
          k = at((ox + ca * d) | 0, (oy + sa * d) | 0),
          y = base + hh * (1 - 0.8 * f * f) * (f < 0.85 ? 1 : 0.7);
        if (y > H[k]) {
          H[k] = y;
          tone[k] = bt;
        }
      }
    }
  }
  //
  for (let q = 0; q < 55; q++) {
    const cx = R() * N,
      cy = R() * N,
      big = 10 + 30 * R() * R(),
      an = R() * 6.283,
      el = 1 + 0.8 * R(),
      t0 = R(),
      ph = R() * 6;
    const nl = (big * big * 0.5) | 0;
    for (let l = 0; l < nl; l++) {
      const ang = R() * 6.283,
        rad = Math.sqrt(R()) * big * (0.8 + 0.3 * Math.sin(ang * 3 + ph) + 0.15 * Math.sin(ang * 5 + 2 * ph));
      const pu = Math.cos(ang) * rad * el,
        pv = (Math.sin(ang) * rad) / el;
      const x = (cx + N + pu * Math.cos(an) - pv * Math.sin(an)) | 0,
        y = (cy + N + pu * Math.sin(an) + pv * Math.cos(an)) | 0;
      const r = 1.8 + 2.6 * R(),
        top = 5.5 + 5 * Math.max(0, 1 - rad / big) + 3 * R(),
        t = sat(0.6 * t0 + 0.4 * R()),
        E = Math.ceil(r);
      for (let v = -E; v <= E; v++)
        for (let u = -E; u <= E; u++) {
          const d = (u * u + v * v) / (r * r);
          if (d >= 1) continue;
          const k = at(x + u, y + v),
            yy = top - 2.5 * d;
          if (yy > H[k] - (shrub[k] ? 0 : 3)) {
            H[k] = yy;
            shrub[k] = 1;
            tone[k] = t;
          }
        }
    }
  }
  //
  const rock1 = (cx, cy, r) => {
    const a0 = R() * 6.283,
      asp = 0.75 + 0.5 * R(),
      K = 5 + ((R() * 3) | 0),
      P = [];
    for (let q = 0; q < K; q++) {
      const ang = a0 + ((q + 0.6 * (R() - 0.5)) * 6.283) / K;
      P.push([Math.cos(ang) * asp, Math.sin(ang) / asp, 0.75 + 0.35 * R()]);
    }
    const tx = (R() - 0.5) * 0.7,
      ty = (R() - 0.5) * 0.7,
      top = 5.5 + r * (0.35 + 0.35 * R()),
      t = R(),
      E = Math.ceil(r * 1.6);
    for (let v = -E; v <= E; v++)
      for (let u = -E; u <= E; u++) {
        let d = 0;
        for (const [px, py, s] of P) d = Math.max(d, (px * u + py * v) / s);
        if (d > r) continue;
        const k = at((cx | 0) + u, (cy | 0) + v),
          y = Math.min(top + 0.6 * a[k] + tx * u + ty * v, (r - d) * 1.8 + 5.0);
        if (y > H[k] * 0.75) {
          H[k] = y;
          stone[k] = 1;
          shrub[k] = 0;
          tone[k] = t;
        }
      }
  };
  for (let q = 0; q < 60; q++) {
    const cx = R() * N + N,
      cy = R() * N + N,
      cnt = 1 + ((R() * R() * 6) | 0);
    for (let i = 0; i < cnt; i++)
      rock1(cx + (i ? (R() - 0.5) * 60 : 0), cy + (i ? (R() - 0.5) * 60 : 0), i ? 2 + 4 * R() : 4 + 9 * R() * R());
  }
  const Hs = blur(H, 1, N),
    S = blur(Hs, 1, N);
  //
  const hl = Math.hypot(SUN_DIR[0], SUN_DIR[2]),
    du = SUN_DIR[0] / hl,
    dv = SUN_DIR[2] / hl,
    rise = Math.max(0.8, SUN_DIR[1] / hl);
  const steps = [1.5, 2.5, 3.5, 5, 6.5, 8, 10, 12],
    off = steps.map((s) => (Math.round(dv * s) & M) * N + (Math.round(du * s) & M));
  const gs = 0.25 / TURF_SLOPE;
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const k = j * N + i,
        o = (L0 * NN + k) * 4,
        p = (L1 * NN + k) * 4,
        h0 = Hs[k];
      let m = -9;
      for (let s = 0; s < steps.length; s++) {
        const oo = off[s],
          t = (Hs[((j * N + oo) & (NN - 1 - M)) + ((i + (oo & M)) & M)] - h0) / steps[s] - rise;
        if (t > m) m = t;
      }
      out[o] = e8(0.5 + (S[at(i + 1, j)] - S[at(i - 1, j)]) * gs * 0.8);
      out[o + 1] = e8(0.5 + (S[at(i, j + 1)] - S[at(i, j - 1)]) * gs * 0.8);
      out[o + 2] = e8(Hs[k] / TURF_TOP);
      out[o + 3] = e8(tone[k]);
      out[p] = e8(1 - 0.9 * sstep(-0.15, 0.35, m));
      out[p + 1] = e8(stone[k]);
      out[p + 2] = e8(shrub[k]);
      out[p + 3] = 255;
    }
  //
  const HF = new Float32Array(NN),
    TF = new Float32Array(NN).fill(0.4);
  fibre(R, N, HF, TF, 12000, 22, 2.2, 1.2);
  fibre(R, N, HF, TF, 8000, 12, 2.2, 2.6);
  const SF = blur(HF, 1, N);
  centred(SF, 0.2);
  centred(TF, 0.2);
  for (let k = 0; k < NN; k++) {
    const o = (LF * NN + k) * 4;
    out[o] = out[o + 1] = 128;
    out[o + 2] = e8(SF[k]);
    out[o + 3] = e8(TF[k]);
  }
}

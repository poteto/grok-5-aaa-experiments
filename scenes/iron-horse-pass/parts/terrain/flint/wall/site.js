//
import { makeGrid, wx, wz, sample } from './frame.js';
import { clamp, sstep, mix, blur } from './util.js';

//
export const CLOSE = { x: -90, y: -36, z0: 10, z1: 80, margin: 6, lim: 1.5, on: false };

export function readSite(heightAt, u0, u1) {
  const G = makeGrid(u0 - 12, u1 + 12, -112, 4, 1);
  const { w, h } = G,
    T = new Float32Array(G.n),
    rimY = new Float32Array(w),
    rimD = new Float32Array(w),
    footY = new Float32Array(w);
  const D0 = -70,
    D1 = 90,
    st = 0.5,
    m = (D1 - D0) / st + 1,
    prof = new Float32Array(m),
    P = new Float32Array(w * m);
  for (let i = 0; i < w; i++) {
    const u = G.U(i);
    for (let q = 0; q < m; q++) {
      const d = D0 + q * st;
      prof[q] = heightAt(wx(u, d), wz(u, d));
    }
    P.set(prof, i * m);
    //
    let q = m - 1,
      run = -1e9;
    for (let j = 0; j < h; j++) {
      const y = G.Y(j);
      while (q > 0 && prof[q] < y) q--;
      let d = D0 + q * st;
      if (q < m - 1 && prof[q] >= y) d += (st * (prof[q] - y)) / Math.max(1e-4, prof[q] - prof[q + 1]);
      T[j * w + i] = d;
    }
  }
  const H = (u, d) => {
    const fi = clamp(u - G.u0, 0, w - 1.001),
      fq = clamp((d - D0) / st, 0, m - 1.001),
      i = fi | 0,
      q = fq | 0,
      a = fi - i,
      b = fq - q,
      k = i * m + q;
    return (P[k] * (1 - b) + P[k + 1] * b) * (1 - a) + (P[k + m] * (1 - b) + P[k + m + 1] * b) * a;
  };
  //
  for (let i = 0; i < w; i++) {
    const u = G.U(i);
    let d = T[(-50 - G.y0) * w + i],
      best = d;
    const floor = u < -40 ? -45 : u > 92 ? -60 : -24;
    for (; d > D0 + 12; d -= 0.5) {
      best = d;
      const s = (H(u, d - 8) - H(u, d)) / 8;
      if (s < 0.45 && H(u, d) > floor) break;
    }
    for (let e = 0; e < 16 && (H(u, best - 2) - H(u, best)) / 2 > 0.6; e++) best -= 0.5;
    rimD[i] = best;
    rimY[i] = Math.max(H(u, best), H(u, best - 2));
  }
  //
  const crestY = new Float32Array(w);
  for (let i = 0; i < w; i++) {
    const u = G.U(i);
    let d = rimD[i];
    for (; d > D0 + 10; d -= 0.5) {
      if (H(u, d) > -14 && (H(u, d - 6) - H(u, d)) / 6 < 0.4) break;
    }
    crestY[i] = H(u, d);
  }
  const Ts = blur(T, w, h, 3, 2);
  //
  const TE = T.slice();
  for (let i = 0; i < w; i++) {
    const jr = clamp(Math.round(rimY[i] - 5 - G.y0), 0, h - 1);
    for (let j = jr + 1; j < h; j++) TE[j * w + i] = T[jr * w + i] - (j - jr) * 0.2;
  }
  const E = blur(TE, w, h, 6, 2);
  const rimS = blur(rimY, w, 1, 2, 2),
    rimDS = blur(rimD, w, 1, 2, 2);
  return {
    G,
    T,
    Ts,
    E,
    TE,
    H,
    rimY: rimS,
    rimD: rimDS,
    t: (u, y) => sample(G, T, u, y),
    ts: (u, y) => sample(G, Ts, u, y),
    crest: (u) => crestY[clamp(Math.round(u - G.u0), 0, w - 1)],
    rim: (u) => rimS[clamp(Math.round(u - G.u0), 0, w - 1)],
    rimAt: (u) => rimDS[clamp(Math.round(u - G.u0), 0, w - 1)],
  };
}

//
export function closeW(u, y, d, fade = 10) {
  if (!CLOSE.on) return 0;
  const x = wx(u, d),
    e = Math.max(CLOSE.x - CLOSE.margin - x, CLOSE.y - CLOSE.margin - y);
  return 1 - sstep(0, fade, e);
}
//
export function limits(u, y, d, out) {
  const west = 1 - sstep(-30, -5, u); //
  let o = mix(7.5, 5.5, west),
    n = 11;
  if (u > 4) {
    out[0] = 24;
    out[1] = 30;
    out[2] = 0;
    return out;
  } //
  const c = closeW(u, y, d);
  //
  const lat = wx(u, d) * 0.175 + wz(u, d) * 0.985,
    tr = u > 40 ? (1 - sstep(10, 20, Math.abs(lat))) * mix(0.5, 1, sstep(-30, -8, y)) : 0;
  out[0] = mix(mix(o, 1.3, c), 0.8, tr);
  out[1] = mix(mix(n, 1.3, c), 0.8, tr);
  out[2] = Math.max(c, tr);
  return out;
}

//
//
//
//
import { SUN_DIR } from '../../world/sun.js';
import { rand, sat } from './range/rutil.js';

export const FLOOR_LAYERS = 6,
  FLOOR_SLOPE = 3.0;
const e8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);

export function floorTiles(seed, N, out, L0, a, b, c, blur) {
  const M = N - 1,
    NN = N * N,
    R = rand(seed + 8808);
  const at = (i, j) => (j & M) * N + (i & M);
  const mk = () => ({ H: new Float32Array(NN), T: new Float32Array(NN) });
  const put = (L, i, j, y, t) => {
    const k = at(i, j);
    if (y > L.H[k]) {
      L.H[k] = y;
      L.T[k] = t;
    }
  };
  const stroke = (L, x, y, an, len, h0, h1, t, bend = 0, wide = 0) => {
    let ca = Math.cos(an),
      sa = Math.sin(an);
    x += 2 * N;
    y += 2 * N;
    const cb = Math.cos(bend / len),
      sb = Math.sin(bend / len);
    for (let d = 0; d < len; d += 0.7) {
      const f = d / len,
        h = h0 + (h1 - h0) * f,
        i = x | 0,
        j = y | 0;
      put(L, i, j, h, t);
      if (wide) {
        put(L, i + 1, j, h * 0.95, t);
        put(L, i, j + 1, h * 0.95, t);
      }
      x += ca * 0.7;
      y += sa * 0.7;
      const q = ca * cb - sa * sb;
      sa = sa * cb + ca * sb;
      ca = q;
    }
  };
  const blob = (L, cx, cy, rx, ry, an, top, drop, t) => {
    const ca = Math.cos(an),
      sa = Math.sin(an),
      E = Math.ceil(Math.max(rx, ry)),
      ci = (cx + N) | 0,
      cj = (cy + N) | 0;
    for (let v = -E; v <= E; v++)
      for (let u = -E; u <= E; u++) {
        const p = (u * ca + v * sa) / rx,
          q = (v * ca - u * sa) / ry,
          d = p * p + q * q;
        if (d >= 1) continue;
        put(L, ci + u, cj + v, top - drop * d, t);
      }
  };
  //
  const G = mk();
  for (let k = 0; k < NN; k++) {
    G.H[k] = 10 + 3 * c[k] + 1.5 * b[k];
    G.T[k] = sat(0.35 + 0.15 * a[k]);
  }
  for (let s = 0; s < 12000; s++) {
    const x = R() * N,
      y = R() * N,
      k = at(x | 0, y | 0),
      h0 = 12 + 3 * c[k] + 6 * R();
    stroke(
      G,
      x,
      y,
      R() * 6.283,
      10 + 16 * R(),
      h0,
      h0 - 3,
      sat(0.4 + 0.15 * a[k] + 0.4 * (R() - 0.5)),
      (R() - 0.5) * 1.5,
    );
  }
  for (let q = 0; q < 420; q++) {
    const cx = R() * N,
      cy = R() * N,
      k0 = at(cx | 0, cy | 0);
    if (R() > 0.65 + 0.45 * c[k0]) continue;
    const r = 7 + 30 * R() ** 2.5,
      ht = 16 + 4 * c[k0] + r * (0.4 + 0.5 * R()),
      t = sat(0.5 + 0.4 * (R() - 0.5) + 0.2 * a[k0]);
    const lean = R() * 6.283,
      lx = Math.cos(lean) * 0.25,
      ly = Math.sin(lean) * 0.25;
    blob(G, cx, cy, r * 0.75, r * 0.65, lean, ht * 0.85, ht * 0.4, t * 0.8);
    for (let s = 0, nb = r * 9; s < nb; s++) {
      const an = R() * 6.283,
        ca = Math.cos(an) + lx,
        sa = Math.sin(an) + ly,
        len = r * (0.5 + 0.9 * R()),
        hh = ht * (0.75 + 0.4 * R());
      stroke(
        G,
        cx + (R() - 0.5) * r * 0.8,
        cy + (R() - 0.5) * r * 0.8,
        Math.atan2(sa, ca) + (R() - 0.5) * 1.5,
        len,
        hh,
        hh * 0.5,
        sat(t + 0.4 * (R() - 0.5)),
        (R() - 0.5) * 1.6,
        1,
      );
    }
  }
  //
  const S = mk();
  for (let k = 0; k < NN; k++) {
    S.H[k] = 8 + 2 * b[k];
    S.T[k] = sat(0.4 + 0.15 * a[k]);
  }
  for (let q = 0; q < 230; q++) {
    const cx = R() * N,
      cy = R() * N,
      k0 = at(cx | 0, cy | 0),
      big = 10 + 36 * R() * R(),
      t0 = sat(0.5 + 0.7 * (R() - 0.5) + 0.15 * a[k0]),
      top = 18 + 16 * R() + 5 * c[k0],
      ph = R() * 6;
    for (let l = 0, nl = big * big * 0.35; l < nl; l++) {
      const an = R() * 6.283,
        f = Math.sqrt(R()),
        rad = f * big * (0.85 + 0.25 * Math.sin(an * 3 + ph));
      const x = cx + Math.cos(an) * rad,
        y = cy + Math.sin(an) * rad,
        h = top * (1 - 0.65 * f * f) + 6 * R(),
        r = 2.2 + 2.2 * R();
      blob(S, x, y, r * 1.4, r * 0.8, an + (R() - 0.5) * 2, h, 3, sat(t0 + 0.4 * (R() - 0.5)));
    }
  }
  //
  const D = mk();
  for (let k = 0; k < NN; k++) {
    D.H[k] = 8 + 2.5 * b[k] + 2 * c[k];
    D.T[k] = sat(0.5 + 0.2 * a[k] + 0.15 * b[k]) * 0.45;
  }
  for (let s = 0; s < 9000; s++) {
    const x = R() * N,
      y = R() * N,
      k = at(x | 0, y | 0),
      r = 1.2 + 3 * R() * R();
    blob(D, x, y, r, r * 0.8, R() * 3, D.H[k] + r * 0.6, r * 0.8, 0.45 * R());
  }
  const stone = (cx, cy, r) => {
    const K = 5 + ((R() * 3) | 0),
      a0 = R() * 6.283,
      asp = 0.7 + 0.6 * R(),
      P = [];
    for (let q = 0; q < K; q++) {
      const an = a0 + ((q + 0.5 * (R() - 0.5)) * 6.283) / K;
      P.push(Math.cos(an) * asp, Math.sin(an) / asp, 0.8 + 0.3 * R());
    }
    const tx = (R() - 0.5) * 0.6,
      ty = (R() - 0.5) * 0.6,
      ci = (cx + N) | 0,
      cj = (cy + N) | 0,
      base = D.H[at(ci, cj)],
      top = base + r * (0.35 + 0.4 * R()),
      t = 0.6 + 0.4 * R(),
      E = Math.ceil(r * 1.5);
    for (let v = -E; v <= E; v++)
      for (let u = -E; u <= E; u++) {
        let d = 0;
        for (let q = 0; q < K * 3; q += 3) {
          const e = (P[q] * u + P[q + 1] * v) / P[q + 2];
          if (e > d) d = e;
        }
        if (d > r) continue;
        const k = at(ci + u, cj + v);
        put(D, ci + u, cj + v, Math.min(top + tx * u + ty * v + 0.5 * b[k], base - 2 + (r - d) * 1.6), t);
      }
  };
  for (let s = 0; s < 1400; s++) {
    const x = R() * N,
      y = R() * N;
    if (R() < 0.6 + 0.4 * c[at(x | 0, y | 0)]) stone(x, y, 1.8 + 3.5 * R() * R());
  }
  for (let q = 0; q < 70; q++) {
    const x = R() * N,
      y = R() * N;
    stone(x, y, 6 + 12 * R() * R());
    for (let i = 0; i < 4; i++) stone(x + (R() - 0.5) * 60, y + (R() - 0.5) * 60, 3 + 5 * R());
  }
  //
  const F = mk();
  for (let k = 0; k < NN; k++) {
    F.H[k] = 6 + 3 * b[k] + 2 * c[k];
    F.T[k] = 0.2 + 0.1 * a[k];
  }
  for (let s = 0; s < 40000; s++) {
    const x = R() * N,
      y = R() * N,
      k = at(x | 0, y | 0),
      h = 9 + 3 * b[k] + 2 * c[k] + 5 * R();
    stroke(F, x, y, R() * 6.283, 5 + 7 * R(), h, h - 1, sat(0.3 + 0.7 * R() * (0.7 + 0.3 * a[k])));
  }
  for (let s = 0; s < 160; s++) {
    const x = R() * N,
      y = R() * N,
      k = at(x | 0, y | 0),
      h = 16 + 3 * b[k] + 2 * c[k];
    stroke(F, x, y, R() * 6.283, 30 + 60 * R(), h, h - 2, 0.05, (R() - 0.5) * 0.6, 1);
  }
  for (let s = 0; s < 120; s++) {
    const x = R() * N,
      y = R() * N,
      k = at(x | 0, y | 0);
    blob(F, x, y, 5, 3, R() * 3, F.H[k] + 5, 4, 0.15);
  }
  const hl = Math.hypot(SUN_DIR[0], SUN_DIR[2]),
    du = SUN_DIR[0] / hl,
    dv = SUN_DIR[2] / hl,
    rise = Math.max(0.6, SUN_DIR[1] / hl);
  const steps = [2, 4, 6, 9, 13, 18, 24],
    off = steps.map((s) => [Math.round(du * s), Math.round(dv * s)]);
  [G, S, D, F].forEach((L, l) => {
    let lo = 1e9,
      hi = -1e9;
    const Hs = l === 2 ? L.H : blur(L.H, 1, N),
      Sm = blur(blur(L.H, 1, N), l < 2 ? 2 : 1, N);
    for (let k = 0; k < NN; k++) {
      if (Hs[k] < lo) lo = Hs[k];
      if (Hs[k] > hi) hi = Hs[k];
    }
    const gs = (0.25 / FLOOR_SLOPE) * [1.3, 1.3, 1.6, 2.2][l],
      rk = rise * [1, 1, 0.8, 0.6][l];
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const k = j * N + i,
          o = ((L0 + l) * NN + k) * 4;
        out[o] = e8(0.5 + (Sm[at(i + 1, j)] - Sm[at(i - 1, j)]) * gs);
        out[o + 1] = e8(0.5 + (Sm[at(i, j + 1)] - Sm[at(i, j - 1)]) * gs);
        out[o + 2] = e8((Hs[k] - lo) / (hi - lo));
        out[o + 3] = e8(L.T[k]);
        let m = -9;
        for (let s = 0; s < 7; s++) {
          const t = (Hs[at(i + off[s][0], j + off[s][1])] - Hs[k]) / steps[s] - rk;
          if (t > m) m = t;
        }
        out[((L0 + 4) * NN + k) * 4 + l] = e8(1 - 0.65 * sat((m + 0.1) / 0.6));
      }
  });
  //
  const Q = mk();
  for (let k = 0; k < NN; k++) Q.H[k] = 6 + 4 * c[k] + 1.5 * b[k];
  for (let g = 0; g < 90; g++) {
    const gx = R() * N,
      gz = R() * N,
      spread = 20 + 50 * R(),
      vig = 0.5 + 0.8 * R();
    for (let q = 0, nq = 4 + ((R() * 14) | 0); q < nq; q++) {
      const cx = gx + (R() + R() - 1) * spread,
        cy = gz + (R() + R() - 1) * spread,
        r = (7 + 18 * R() * R()) * (0.7 + 0.4 * vig),
        ht = 8 + r * (0.5 + 0.5 * R()) * vig;
      blob(Q, cx, cy, r, r * (0.7 + 0.4 * R()), R() * 3, ht, ht * 0.8, 0);
    }
  }
  for (let k = 0; k < NN; k++) Q.H[k] += 1.5 * b[k];
  const Qs = blur(blur(Q.H, 1, N), 2, N),
    st2 = [3, 6, 10, 15, 21, 28, 36],
    of2 = st2.map((s) => [Math.round(du * s), Math.round(dv * s)]);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const k = j * N + i,
        o = ((L0 + 5) * NN + k) * 4,
        gs = 0.5 / FLOOR_SLOPE;
      out[o] = e8(0.5 + (Qs[at(i + 1, j)] - Qs[at(i - 1, j)]) * gs);
      out[o + 1] = e8(0.5 + (Qs[at(i, j + 1)] - Qs[at(i, j - 1)]) * gs);
      out[o + 2] = e8(Qs[k] / 36);
      let m = -9;
      for (let s = 0; s < 7; s++) {
        const t = (Qs[at(i + of2[s][0], j + of2[s][1])] - Qs[k]) / st2[s] - rise;
        if (t > m) m = t;
      }
      out[o + 3] = e8(1 - sat((m + 0.1) / 0.5));
    }
}

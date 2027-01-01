import * as WC from '../../water/color.js';

export const NR = 12,
  NS = 32,
  S0 = -6,
  S1 = 4,
  RMAX = 48;
export const SEEN = {
  amp: 0.22,
  far: 0.8,
  asym: 0.6,
  up: 3.0,
  dn: 3.0,
  top: 0.85,
  veil: 0.0042,
  veilMax: 0.14,
  deep: 0.8,
  expo: 1.05,
  gain: 0.9,
  gainFar: 0.55,
};

const lum = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

export function seenTable(tab, film, over = {}) {
  const K = { ...SEEN, ...over };
  const out = new Float32Array(NR * NS * 4);
  const Q = tab(WC.CAL_X),
    Q3 = tab(WC.CAL_X + 2),
    piv = 1 / Math.max(tab(5)[3], 1e-4);
  const slope = film.slope,
    n = 1 / Math.max(film.shoulder, 0.3),
    tg = 0.113 / (1 - 0.113 ** n) ** (1 / n),
    sc = tg ** (1 / slope) / 0.2;
  const shown = (x) => {
    const u = Math.max(x, 1e-6) * sc,
      c = u ** slope / (1 + u ** (slope * n)) ** (1 / n);
    return c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055;
  };
  const CAL_T = WC.COL_P + 2 * WC.COL_T;
  const at = (o, r) => {
    const x = Math.sqrt(Math.min(1, Math.max(0, r / WC.COL_FAR))) * (WC.COL_T - 1),
      i = Math.min(WC.COL_T - 2, Math.floor(x)),
      f = x - i,
      a = tab(o + i),
      b = tab(o + i + 1);
    return a.map((v, k) => v + (b[k] - v) * f);
  };
  for (let j = 0; j < NR; j++) {
    const r = RMAX * (j / (NR - 1)) ** 2;
    const G = at(WC.COL_P, r),
      C = at(CAL_T, r);
    const g =
      piv *
      lum(G[0], G[1], G[2]) *
      C[1] *
      K.gain *
      (1 + (K.gainFar - 1) * Math.min(1, Math.max(0, (r - 15) / 30))) *
      K.expo;
    const veil = Math.min(K.veilMax, K.veil * r) * K.expo;
    const curve = (st) => {
      const hi = Math.max(st - Q[1], 0),
        lo = Math.max(Q3[1] - st, 0),
        lift = (Q3[0] * lo * lo) / (lo + 1);
      return (
        st + Math.min(2, Math.max(-2, C[0] * (st + 0.678))) - (Q[0] * hi * hi) / (hi + 1) + (5 * lift) / (5 + lift)
      );
    };
    const M = 160,
      a0 = S0 - 3,
      a1 = S1 + 4,
      D = new Float32Array(M + 1),
      step = (a1 - a0) / M;
    for (let i = 0; i <= M; i++) D[i] = shown(g * 2 ** curve(a0 + i * step) + veil);
    const look = (s) => {
      const x = Math.min(M - 1e-3, Math.max(0, (s - a0) / step)),
        i = x | 0;
      return D[i] + (D[i + 1] - D[i]) * (x - i);
    };
    const find = (s, want, lim) => {
      let lo = 0,
        hi = lim;
      const sg = Math.sign(want - look(s)) || 1;
      if ((look(s + sg * lim) - want) * sg < 0) return sg * lim;
      for (let k = 0; k < 12; k++) {
        const mid = (lo + hi) / 2;
        if ((look(s + sg * mid) - want) * sg < 0) lo = mid;
        else hi = mid;
      }
      return (sg * (lo + hi)) / 2;
    };
    const amp = K.amp * (1 + (K.far - 1) * Math.min(1, Math.max(0, (r - 6) / 24)));
    for (let i = 0; i < NS; i++) {
      const s = S0 + ((S1 - S0) * i) / (NS - 1),
        d0 = look(s);
      const up = Math.max(0, Math.min(look(s + K.up), Math.max(K.top, d0)) - d0),
        dn = Math.max(0, d0 - look(s - K.dn));
      const t = Math.min(1, Math.max(0, (s + 4.5) / 3)),
        am = amp * (K.deep + (1 - K.deep) * t * t * (3 - 2 * t));
      const sym = Math.min(am, Math.min(up, dn) / 1.6);
      const au = sym + (Math.min(am, up / 1.6) - sym) * K.asym,
        ad = sym + (Math.min(am, dn / 1.6) - sym) * K.asym;
      const o = (j * NS + i) * 4;
      out[o] = ad > 1e-4 ? find(s, d0 - 2 * ad, K.dn * 1.2) : 0;
      out[o + 1] = ad > 1e-4 ? find(s, d0 - ad, K.dn) : 0;
      out[o + 2] = au > 1e-4 ? find(s, d0 + au, K.up) : 0;
      out[o + 3] = au > 1e-4 ? find(s, d0 + 2 * au, K.up * 1.2) : 0;
    }
  }
  return out;
}

export function plainTable(k = 0.5) {
  const out = new Float32Array(NR * NS * 4);
  for (let i = 0; i < NR * NS; i++) out.set([-2 * k, -k, k, 2 * k], i * 4);
  return out;
}

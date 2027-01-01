//
//
export const IN = 0.0254,
  FT = 0.3048,
  KIP = 4.448,
  KSI = 6895;
export const DESIGN_E = 50;

//
export const ALLOW = {
  fb: 1.5 * KSI, //
  fc: 1.2 * KSI, //
  fcp: 0.4 * KSI, //
  ft: 1.1 * KSI, //
  fv: 0.17 * KSI, //
  E: 1600 * KSI,
  iron: 14 * KSI, //
  wind: 1.44, //
  windEmpty: 2.4, //
  density: 6.0, //
};
export const DECK_DL = 7.5; //

const axleCache = {};
export function cooper(E = DESIGN_E) {
  if (axleCache[E]) return axleCache[E];
  const pos = [0, 8, 13, 18, 23, 32, 37, 43, 48],
    k = [0.5, 1, 1, 1, 1, 0.65, 0.65, 0.65, 0.65],
    ax = [];
  for (const o of [0, 56]) pos.forEach((p, i) => ax.push({ x: (o + p) * FT, P: k[i] * E * KIP }));
  for (let x = 109; x < 230; x += 3) ax.push({ x: (x + 1.5) * FT, P: E * 0.3 * KIP });
  return (axleCache[E] = ax);
}

const fcache = new Map();
/*                                                                         */
export function spanForces(L, E = DESIGN_E) {
  const key = Math.round(L * 20) + '/' + E;
  let r = fcache.get(key);
  if (r) return r;
  const ax = cooper(E),
    reach = Math.min(ax[ax.length - 1].x, 34 + L),
    step = L < 9 ? 0.1 : 0.3;
  let M = 0,
    V = 0;
  const xs = [],
    Ps = [];
  for (let o = -reach; o <= L; o += step) {
    xs.length = Ps.length = 0;
    let RA = 0,
      tot = 0;
    for (const a of ax) {
      const x = o + a.x;
      if (x < 0) continue;
      if (x > L) break;
      xs.push(x);
      Ps.push(a.P);
      RA += (a.P * (L - x)) / L;
      tot += a.P;
    }
    V = Math.max(V, RA, tot - RA);
    let sh = RA,
      m = 0,
      px = 0;
    for (let i = 0; i < xs.length; i++) {
      m += sh * (xs[i] - px);
      px = xs[i];
      sh -= Ps[i];
      if (m > M) M = m;
    }
  }
  r = { M, V };
  fcache.set(key, r);
  return r;
}
/*                                                    */
export function pierReaction(a, b, E = DESIGN_E) {
  const ax = cooper(E);
  let R = 0;
  for (let o = -36 - b; o <= a + b; o += 0.25) {
    let r = 0;
    for (const q of ax) {
      const x = o + q.x;
      if (x < 0) continue;
      if (x > a + b) break;
      r += q.P * (x < a ? x / a : (a + b - x) / b);
    }
    if (r > R) R = r;
  }
  return R;
}

//
export const STRINGER_STOCK = [
  [8, 16],
  [8, 18],
  [9, 18],
  [10, 18],
  [10, 20],
];
/*                                                                                           */
export function sizeStringer(L, E = DESIGN_E, layers = 1, depthIn = 0) {
  const { M } = spanForces(L, E);
  let best = null;
  for (const [w, d] of STRINGER_STOCK) {
    if (depthIn && d !== depthIn) continue;
    for (let n = layers > 1 ? 2 : 3; n <= 4; n++) {
      const b = n * w * IN,
        h = d * IN * layers;
      const dl = b * h * ALLOW.density + DECK_DL / 2;
      const Mt = M / 2 + (dl * L * L) / 8;
      const S = ((b * h * h) / 6) * (layers > 1 ? 0.75 : 1),
        sig = Mt / S;
      if (sig > ALLOW.fb) continue;
      const cost = n * w * d * layers * (1 + 0.01 * d) + n * 12;
      if (!best || cost < best.cost)
        best = { n, w: w * IN, d: d * IN, layers, win: w, din: d, util: sig / ALLOW.fb, cost, L };
    }
  }
  return best;
}
/*                                                               */
export const colAllow = (len, d) => ALLOW.fc * Math.max(0.3, 1 - len / (60 * d));
const SQUARES = [12, 14, 16];
/*                                                                                                         */
export function sizePost(P, len, minIn = 12) {
  for (const twin of [1, 2])
    for (const s of SQUARES) {
      if (s < minIn) continue;
      const a = s * IN,
        A = a * a * twin;
      const cap = Math.min(A * colAllow(len, a), A * ALLOW.fcp * 1.25); //
      if (cap >= P) return { a, inch: s, twin, util: P / cap };
    }
  return null;
}
const BARS = [
  [4, 10],
  [4, 12],
  [6, 10],
  [6, 12],
  [8, 10],
  [8, 12],
  [10, 10],
  [10, 12],
  [12, 12],
  [12, 14],
  [14, 14],
];
/*                                                                                */
export function sizeBrace(T, minIdx = 0, list = BARS) {
  for (let i = minIdx; i < list.length; i++) {
    const [t, w] = list[i];
    const cap = t * w * IN * IN * ALLOW.ft * 0.55;
    if (cap >= T) return { t: t * IN, w: w * IN, inch: list[i] };
  }
  const [t, w] = list[list.length - 1];
  return { t: t * IN, w: w * IN, inch: [t, w] };
}
export function sizeStrut(
  C,
  len,
  list = [
    [8, 8],
    [8, 10],
    [10, 10],
    [10, 12],
    [12, 12],
    [12, 14],
    [14, 14],
  ],
) {
  for (const [a, b] of list) {
    const cap = a * b * IN * IN * colAllow(len, a * IN);
    if (cap >= C) return { t: a * IN, w: b * IN, inch: [a, b] };
  }
  const [a, b] = list[list.length - 1];
  return { t: a * IN, w: b * IN, inch: [a, b] };
}
export function sizeCap(M, width) {
  for (const d of [12, 14, 16, 18]) if (((width * (d * IN) ** 2) / 6) * ALLOW.fb >= M) return d * IN;
  return 18 * IN;
}
export function rodDia(T, n = 1) {
  for (let q = 3; q <= 12; q++) {
    const d = (q / 4) * IN;
    if (((n * Math.PI * d * d) / 4) * ALLOW.iron >= T) return d;
  }
  return 3 * IN;
}
/*                                                                                                             */
export function chooseBatter(H, trib, u0, deadPerM = 14) {
  const trainH = 3.0,
    Wtrain = 55 * trib;
  const Ftr = ALLOW.wind * trainH * trib + 15; //
  const Fst = ALLOW.wind * 0.4 * H * trib;
  const Mot = Ftr * (H + 1.2 + trainH / 2) + (Fst * H) / 2;
  const G = Wtrain + deadPerM * trib;
  for (const b of [1.5 / 12, 2 / 12, 2.5 / 12, 3 / 12]) if (G * (u0 + b * H) >= 2.0 * Mot) return b;
  return 3 / 12;
}

/*                                                      */
const clampN = (x, a, b) => Math.min(b, Math.max(a, x));
//
export const howeDepth = (L) => Math.max(2.1, L / 6.8 + Math.max(0, L - 16) * 0.05);
export function sizeHowe(L, E = DESIGN_E, depth = 3.1, np = 8) {
  const p = L / np;
  const { M, V } = spanForces(L, E);
  const dl = (DECK_DL + 0.75 * L) / 2;
  const F = (M / 2 + (dl * L * L) / 8) / depth;
  //
  let chord = null;
  outer: for (const [w, d] of L < 16
    ? [
        [7, 12],
        [8, 12],
        [8, 14],
        [8, 16],
      ]
    : [
        [8, 14],
        [8, 16],
        [8, 18],
      ])
    for (const n of [4]) {
      if (n * w * d * IN * IN * 0.65 * ALLOW.ft >= F && n * w * d * IN * IN * colAllow(p, d * IN) >= F) {
        chord = { n, w: w * IN, d: d * IN, win: w, din: d };
        break outer;
      }
    }
  chord ||= { n: 4, w: 8 * IN, d: 18 * IN, win: 8, din: 18 };
  const diag = Math.hypot(p, depth),
    sin = depth / diag;
  const panels = [];
  for (let i = 0; i < np; i++) {
    const k = Math.min(i, np - 1 - i);
    const v = dl * (L / 2 - (k + 0.5) * p) + (V / 2) * ((np - k - 0.5) / np) ** 2 * 1.1;
    const C = Math.max(v, 60) / sin;
    panels.push({
      C,
      strut: sizeStrut(C / 2, diag, [
        [8, 8],
        [8, 10],
        [10, 10],
        [10, 12],
      ]),
      counter: sizeStrut(C * 0.3 + 40, diag, [
        [6, 8],
        [6, 10],
        [8, 10],
        [8, 12],
        [10, 10],
      ]),
      shear: v,
    });
  }
  const rods = [];
  for (let i = 0; i <= np; i++) {
    const k = Math.min(i, np - i);
    const v = i === 0 || i === np ? 0 : panels[Math.max(0, k - 1)].shear;
    rods.push(rodDia(Math.max(v, 120), 3));
  }
  const pitch = 0.75; //
  return { L, depth, np, p, chord, panels, rods, F, V, dl, gauge: 3.8, pitch };
}

/*                                                                                 */
export function sizeLeg(P, len) {
  for (const [n, s] of [
    [2, 12],
    [2, 14],
    [2, 16],
    [4, 12],
    [4, 14],
    [4, 16],
    [4, 18],
  ]) {
    const a = s * IN,
      A = a * a * n;
    //
    const cap = A * colAllow(len, a) * 0.9;
    if (cap >= P) return { a, n, inch: s, util: P / cap };
  }
  return { a: 18 * IN, n: 4, inch: 18, util: 1 };
}
/*                                                                                                */
export function towerWind(H, trib, deckD = 4) {
  const Fd = ALLOW.wind * (3.0 * trib + 0.6 * deckD * trib) + 20; //
  const Ft = ALLOW.wind * 3.0 * H; //
  return { V: Fd + Ft, M: Fd * (H + 3) + (Ft * H) / 2, Fd };
}
/*                                                                                                                                                              */
export function towerBatter(H, trib, u0, G) {
  const { M } = towerWind(H, trib);
  for (const b of [2 / 12, 2.5 / 12, 3 / 12]) if ((G + 15 * trib) * (u0 + b * H) >= 1.8 * M) return b;
  return 3 / 12;
}

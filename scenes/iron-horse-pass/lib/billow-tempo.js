//
//
//
//

//
//
const BEATS = {
  name: 'merge',
  length: 35, //
  slip: 5.8, //
  reveal: [7.5, 11.5], //
  rockfall: null, //
  trestle: 15.7, //
  hero: [22.3, 24.7], //
  finale: 26.8, //
  //
  //
};
//

const r2 = (x) => Math.round(x * 100) / 100;
export const CUT = (() => {
  const B = BEATS,
    rev = B.reveal,
    hasFall = Array.isArray(B.rockfall);
  //
  //
  const f0 = Math.max(hasFall ? B.rockfall[0] : Math.min(rev[1], B.trestle - 4.2), rev[0] + 1.5),
    f1 = hasFall ? Math.max(B.rockfall[1], f0 + 1) : Math.max(f0 + 1, r2(B.trestle + 0.3));
  const h0 = Math.max(B.hero[0], f1 + 2.5),
    h1 = Math.max(B.hero[1], h0 + 1);
  const d0 = Math.max(B.trestle, f1 - 0.3),
    e0 = Math.max(B.finale, h0 + 3);
  const S = (a, b, k = 1) => [r2(a), r2(b), k];
  return {
    name: B.name,
    length: B.length,
    slip: B.slip,
    reveal: rev,
    rockfall: [f0, f1],
    quiet: hasFall,
    trestle: B.trestle,
    hero: [h0, h1],
    finale: e0,
    //
    //
    cocks: B.cocks || [
      S(-8, Math.min(rev[0] + 3.3, rev[1] - 0.3)),
      S(h0 - 0.3, Math.max(h0 + 1.2, Math.min(h0 + 1.9, h1 - 0.3)), 0.8),
    ],
    whistle:
      B.whistle || [S(d0 + 0.8, d0 + 2.2), S(h0 + 0.5, h0 + 1.7, 0.8)].filter((w, i, L) => !i || w[0] >= L[i - 1][1]),
    safety: B.safety || [S(B.slip - 0.5, B.slip + 2.4)],
    injector: B.injector || [S(B.slip, B.slip + 2.6)],
    //
    firing: B.firing || [S(rev[0] - 1.1, rev[0] + 2.3), S(d0 + 3.1, d0 + 6.3, 0.75)],
  };
})();

const cl = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const sm = (a, b, x) => {
  const t = cl((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
//
export const win = (t, a, b, i = 0.3, o = 0.5) => sm(a, a + i, t) * (1 - sm(b - o, b, t));
const spans = (L, i, o) => (t) => {
  let v = 0;
  for (const [a, b, k = 1] of L) if (t > a && t < b) v = Math.max(v, k * win(t, a, b, i, o));
  return v;
};

export const LENGTH = CUT.length;
export const MARKS = CUT;

//
export const beatOf = {
  reveal: (t) => win(t, CUT.reveal[0] - 3.5, CUT.reveal[1] + 0.8, 2.0, 1.5),
  hush: (t) => (CUT.quiet ? win(t, CUT.rockfall[0] - 0.8, CUT.rockfall[1] + 0.3, 1.2, 1.2) : 0),
  deck: (t) => sm(CUT.trestle - 2.5, CUT.trestle + 1.5, t),
  hero: (t) => win(t, CUT.hero[0] - 4, CUT.hero[1] + 0.5, 2.0, 1.5),
  finale: (t) => sm(CUT.finale - 4, CUT.finale + 2, t),
};

const R0 = CUT.reveal[0],
  F0 = CUT.rockfall[0],
  F1 = CUT.rockfall[1],
  D0 = Math.max(CUT.trestle, F1 - 0.3),
  H0 = Math.max(CUT.hero[0], D0 + 5),
  E0 = Math.max(CUT.finale, H0 + 3);
//
//
//
//
//
//
//
const ROWS = [
  [-40, 0.75, 1.0, 1.05, 0.15, 0.5, 1.1],
  [-14, 0.8, 1.0, 1.1, 0.2, 0.6, 1.1],
  [-6, 0.9, 1.15, 1.15, 0.2, 0.8, 1.1],
  [0.5, 1.05, 1.25, 1.2, 0.2, 1.0, 1.05], //
  [CUT.slip - 2.3, 1.12, 1.3, 1.22, 0.2, 1.0, 1.05],
  [CUT.slip - 0.4, 1.3, 1.3, 1.25, 0.3, 1.0, 1.0], //
  [R0, 1.2, 1.1, 1.22, 0.6, 0.8, 1.0], //
  [F0 - 1.5, 1.12, 1.05, 1.18, 0.45, 0.7, 1.0],
  [F0 + 0.5, 0.98, 1.0, 1.08, 0.2, 0.5, 0.95], //
  [F1 - 1.0, 1.0, 1.05, 1.12, 0.15, 0.5, 1.1],
  [D0 + 1.3, 1.05, 1.1, 1.2, 0.2, 0.5, 1.4], //
  [D0 + 4.0, 1.15, 1.15, 1.28, 0.4, 0.5, 1.6], //
  [H0 + 0.5, 1.15, 1.15, 1.28, 0.3, 0.5, 1.8], //
  [E0 + 1.5, 1.0, 1.05, 1.3, 0.15, 0.4, 2.0], //
  [E0 + 25, 1.0, 1.05, 1.3, 0.15, 0.4, 2.0],
];
//
for (let i = 1; i < ROWS.length; i++) if (ROWS[i][0] <= ROWS[i - 1][0]) ROWS[i][0] = ROWS[i - 1][0] + 0.1;
const KEYS = ['effort', 'lift', 'mass', 'smoke', 'beat', 'life'];

export function tempo(t) {
  let i = 1;
  while (i < ROWS.length - 1 && ROWS[i][0] < t) i++;
  const a = ROWS[i - 1],
    b = ROWS[i],
    u = sm(a[0], b[0], t),
    o = {};
  KEYS.forEach((k, j) => {
    o[k] = a[j + 1] + (b[j + 1] - a[j + 1]) * u;
  });
  return o;
}

//
//
export const SURGES = (() => {
  const S = [
    [-3.2, 1.0],
    [-0.6, 0.9],
    [1.8, 1.1],
    [CUT.slip, 1.25],
  ];
  for (let t = CUT.slip + 2.0, i = 0; t < (CUT.quiet ? F0 - 0.8 : D0 - 0.8); t += 2.0, i++)
    S.push([t, i % 2 ? 0.9 : 1.1]);
  const K = [1.0, 1.2, 0.95, 1.25, 1.0, 1.15, 0.95, 1.1],
    G = [2.0, 2.2, 2.0, 2.1, 2.6, 2.4, 2.8];
  for (let t = D0 + 0.7, i = 0; t < 70; t += G[i % G.length], i++) S.push([+t.toFixed(2), K[i % K.length]]);
  return S;
})();
export const surge = (t) => {
  let s = 0;
  for (const [c, k] of SURGES) {
    const x = (t - c) / 0.45;
    if (x > -4 && x < 4) s += k * Math.exp(-x * x);
  }
  return s;
};

//
export const firing = spans(CUT.firing, 0.6, 1.3);

//
export const BREATHS = {
  cocks: ((L) => (t) => {
    let v = 0;
    for (const [a, b, k = 1] of L)
      if (t > a && t < b) v = Math.max(v, k * win(t, a, b, 0.3, Math.min(1.4, 0.35 * (b - a))));
    return v;
  })(CUT.cocks),
  safety: spans(CUT.safety, 0.12, 0.6),
  whistle: spans(CUT.whistle, 0.08, 0.3),
  injector: spans(CUT.injector, 0.35, 0.8),
  //
  aux: (t) => 1,
};

//
//
export function wind(t) {
  const open = sm(D0 - 3, D0 + 6, t),
    gust = 0.6 * Math.exp(-(((t - H0) / 2.5) ** 2)),
    k = 1 - 0.4 * beatOf.hush(t);
  return [(0.5 + 0.3 * open) * k, 0, (0.4 - 1.6 * open - gust) * k];
}

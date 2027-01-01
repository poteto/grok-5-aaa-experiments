import { MAT, SHAPE, CL, add, rng, UP } from './kit.js';
export function dressFittings(K) {
  const { W, D, C, H_, M, A } = K;
  const bays = (K.bays || []).filter((q) => q.A && q.B && q.P && q.A.kind === 'bent' && !q.A.anchor && !q.B.anchor);
  if (!bays.length || !K.ubAt) return;
  const sd = -(D.walk || -1),
    keepR = W.R;
  W.R = rng(8123);
  W.flex = null;
  K.env = null;
  K.detail = 0;
  const CH = { shape: SHAPE.TIE, skip: 1, still: 1 },
    PALE = { ...CH, gain: 1.05, silver: 0.15 };
  const ub = K.ubAt,
    off = A / 2 + 0.3;
  const Fl = (s, o, y) => C(s, sd * (ub(s, y) + o), y);
  const mid = (q) => (q.A.s + q.B.s) / 2;
  const has = (q, k) => q.P[k] && q.P[k].shared && q.P[k].yT - q.P[k].yB > 3;
  const nearest = (list, s) => list.reduce((m, q) => (!m || Math.abs(mid(q) - s) < Math.abs(mid(m) - s) ? q : m), null);
  const used = [],
    free = (q, e = 0) => !used.some((u) => Math.abs(q.A.s - u) < 2 + e);
  const open = bays.filter((q) => K.close(mid(q)) && q.B.kind === 'bent' && has(q, 1));
  for (const want of D.footLadders || [84]) {
    const list = open.filter((q) => free(q));
    const q = list.find((q) => want >= q.A.s && want < q.B.s) || nearest(list, want);
    if (!q) continue;
    const b = q.A,
      R = K.at('lad' + Math.round(want), b.s);
    let k = 0;
    while (k < Math.min(q.P.length - 1, 5) && q.P[k].yT - q.P[k].yB >= 3) k++;
    if (!k) continue;
    K.env = b.env || null;
    const x = b.s + Math.min((K.halfAt ? K.halfAt(b, k - 1) : A / 2) + 0.8, (q.B.s - b.s) / 2),
      o = off + 0.16,
      hw = 0.3;
    const y1 = K.STR_BOT - 0.05,
      y0 = q.P[k - 1].yB + 0.2,
      g = D.footLadderG ?? 0.62;
    const O = { ...CH, gain: g, silver: -0.3, s: x },
      ro = { ...O, cl: CL.MID, keep: K.KEEP2, gain: g * 1.08, shadow: false };
    for (let i = 0; i < k; i++) {
      const ya = i ? q.P[i - 1].yB + 0.2 : y1,
        yb = q.P[i].yB + 0.2;
      for (const d of [-hw, hw])
        M('railpost', Fl(x + d, o, yb), Fl(x + d, o, ya), 0.1, 0.17, H_(x), { ...O, gain: g + R.s(0.05) });
      for (const y of i ? [yb] : [yb, K.CAP_BOT - 0.2])
        M('chock', Fl(b.s - 0.1, o - 0.14, y), Fl(x + 0.45, o - 0.14, y), 0.16, 0.12, UP, O);
    }
    const n = Math.floor((y1 - y0) / 0.4);
    for (let i = 1; i <= n; i++) {
      const y = y0 + (i * (y1 - y0)) / (n + 0.5);
      M('handrail', Fl(x - hw, o + 0.03, y), Fl(x + hw, o + 0.03, y), 0.08, 0.09, UP, ro);
    }
    used.push(b.s);
  }
  K.env = null;
  const barrel = (p, s, k, red) => {
    W.part(SHAPE.BARREL, MAT.WOOD, p, UP, H_(s), 0.95 * k, 0.33 * k, 0.33 * k, {
      role: 'barrel',
      age: 0.7,
      cl: CL.MAIN,
      s,
      flex: null,
    });
    if (red)
      W.part(SHAPE.ROD, MAT.PAINT, add(p, [0, 0.3 * k, 0]), UP, H_(s), 0.34 * k, 0.338 * k, 0.338 * k, {
        paint: 0,
        s,
        flex: null,
        still: 1,
        lineside: true,
        cl: CL.MID,
        keep: K.KEEP2,
        shadow: false,
      });
  };
  for (const want of D.footBarrels || [-38, 74, 130]) {
    const q = nearest(
      bays.filter((q) => has(q, 0) && free(q, 1)),
      want,
    );
    if (!q) continue;
    const s = q.A.s,
      F = K.frameAt(s),
      y = q.P[0].yB + 0.36,
      l = ub(s, y) + off,
      P = (a, d, yy) => F.P(a, sd * (l + d), yy);
    K.at('bar' + want, s);
    M('plank', P(-1.1, 0.55, y - 0.05), P(1.1, 0.55, y - 0.05), 0.1, 1.05, UP, PALE);
    M('plank', P(-1.1, 1.07, y + 0.08), P(1.1, 1.07, y + 0.08), 0.18, 0.06, UP, PALE);
    for (const d of [-0.75, 0.75]) {
      M('jack', P(d, -1.6, y - 0.22), P(d, 1.2, y - 0.22), 0.24, 0.18, UP, CH);
      M('knee', P(d * 0.4, -0.1, y - 1.7), P(d, 0.95, y - 0.3), 0.16, 0.18, F.H, CH);
    }
    barrel(P(-0.5, 0.58, y), s, 1.08, 1);
    barrel(P(0.42, 0.6, y), s, 1.08, 0);
    M('railpost', P(1.1, 1.05, y - 0.3), P(1.1, 1.05, y + 1.6), 0.12, 0.12, F.H, CH);
    M('handrail', P(1.0, 1.05, y + 1.55), P(2.5, 1.05, y + 1.55), 0.1, 0.1, UP, CH);
    M('knee', P(1.1, 1.05, y + 0.9), P(1.8, 1.05, y + 1.52), 0.08, 0.08, F.R, CH);
    for (const d of [1.75, 2.25])
      W.part(SHAPE.BUCKET, MAT.IRON, P(d, 1.05, y + 0.92), UP, H_(s), 0.36, 0.18, 0.18, {
        cl: CL.MID,
        keep: K.KEEP2,
        hang: 1,
        s,
        flex: null,
      });
  }
  W.R = keepR;
  K.detail = 1;
  K.camp = 0;
}

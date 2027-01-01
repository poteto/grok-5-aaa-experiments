//
//
import { core, G } from './skin-core.js';

export function laySkin(K, H, clear) {
  const Z = core(K, H, clear),
    { lod, E, NB, NCOL, iBay1, open, S, P, panel, sheet } = Z;
  const BED = -0.62,
    TOP = 0.12,
    GAP = lod ? 0.08 : 0.045;
  const xF = E[iBay1],
    xE = E[NB];
  const age = (x) => (x > xF ? 0.7 : x > E[7] ? 0.4 : x > E[3] ? 0.3 : 0.2);
  const reserve = (x0, x1, s0, s1) => Z.keep.push([x0, x1, s0, s1]);
  const fixed = Z.keep.slice();
  const front = (c) => E[open[c][1]];
  //
  for (let c = 0; c < NCOL; c++)
    for (const [x0, x1, adv] of Z.runs(c)) {
      const s0 = S(c),
        s1 = S(c + 1);
      sheet(G.SHELL, x0, x1, s0, s1, BED);
      sheet(G.DARK, x0, x1, s0, s1, BED - 0.12, true);
      if (adv) {
        Z.wallX(G.BARE, x0, s0, s1, BED - 0.12, 0.0, -1);
        panel(G.BARE, x0, x0 + 1.4, s0, s1, 0.0, { d: 0.62, ch: 0.04, age: 0 });
      } else Z.wallX(G.FRAME, x0, s0, s1, BED - 0.12, 0, -1);
      Z.wallX(G.FRAME, x1, s0, s1, BED - 0.12, 0, 1);
      for (const [cc, s, sg] of [
        [c - 1, s0, -1],
        [c + 1, s1, 1],
      ]) {
        const [a, e] = open[(cc + NCOL) % NCOL];
        const p = Math.max(x0, E[a]),
          q = Math.min(x1, E[e]);
        if (q > p) Z.wallS(G.BARE, s, p, q, BED - 0.12, 0.05, sg);
      }
    }
  //
  for (const k of fixed) {
    panel(G.SHIELD, ...k, 0.06, { d: 0.65, ch: 0.05, age: age(k[0]), tag: 3, side: G.EDGE });
  }
  //
  function raceway(x0, x1, s0, w, bridges = []) {
    const s1 = s0 + w;
    reserve(x0, x1, s0, s1);
    sheet(G.DARK, x0, x1, s0, s1, BED + 0.03);
    const k = Math.min(1, w / 2.4);
    const lines = lod
      ? [
          [0.32, 0.34, G.PIPE],
          [0.72, 0.26, G.FRAME],
        ]
      : [
          [0.2, 0.3, G.BLANKET],
          [0.45, 0.22, G.PIPE],
          [0.64, 0.15, G.PIPE],
          [0.79, 0.12, G.LINE],
          [0.9, 0.1, G.LINE],
        ];
    for (const [f, r, g] of lines) Z.pipe(g, x0, x1, s0 + w * f, BED + 0.12 + r * k, r * k);
    for (const s of [s0, s1 - 0.2]) panel(G.FRAME, x0, x1, s, s + 0.2, TOP + 0.14, { d: 0.9, ch: 0.04 });
    const st = Z.stations(x0, x1, lod ? 1 : 2);
    st.forEach((x, i) => {
      if (i && i < st.length - 1) panel(G.FRAME, x - 0.1, x + 0.1, s0 + 0.2, s1 - 0.2, BED + 0.7, { d: 0.1, ch: 0 });
    });
    for (const [a, l] of bridges)
      panel(G.SHIELD, a, a + l, s0 + 0.22, s1 - 0.22, TOP + 0.04, { d: 0.2, tag: 2, age: age(a), side: G.EDGE });
    for (const x of [x0, x1 - 1.2]) panel(G.FRAME, x, x + 1.2, s0, s1, TOP + 0.25, { d: 1, tag: 1 });
  }
  //
  function radiators(x0, x1, s0, s1, h = 0.8) {
    reserve(x0, x1, s0, s1);
    panel(G.EDGE, x0, x1, s0, s1, -0.1, { d: 0.52, ch: 0, tag: 3 });
    const n = Math.max(1, Math.round((x1 - x0) / 7)),
      L = (x1 - x0) / n;
    for (let i = 0; i < n; i++) {
      const a = x0 + i * L + 0.12,
        c = x0 + (i + 1) * L - 0.12;
      panel(G.RAD, a, c, s0 + 0.8, s1 - 0.2, h, { d: 0.18, ch: 0.05, side: G.EDGE, age: 0.3 });
      if (!lod)
        for (const f of [0.2, 0.8])
          for (const t of [0.25, 0.8])
            Z.box(G.FRAME, a + (c - a) * f, s0 + (s1 - s0) * t, h / 2 - 0.1, 0.1, 0.1, h / 2);
    }
    Z.pipe(G.PIPE, x0, x1, s0 + 0.4, 0.2, 0.24);
  }
  //
  function bay(x0, x1, s0, s1, kind = 0) {
    reserve(x0, x1, s0, s1);
    sheet(G.DARK, x0, x1, s0, s1, BED + 0.03);
    Z.pipe(G.PIPE, x0, x1, s0 + 0.6, BED + 0.45, 0.24);
    if (!lod) Z.pipe(G.LINE, x0, x1, s0 + 1.05, BED + 0.35, 0.12);
    const a = s0 + 1.4,
      e = s1 - 0.35;
    if (kind === 1) {
      //
      const m = Math.max(1, Math.round((e - a) / 1.7)),
        w = (e - a) / m;
      for (let i = 0; i < m; i++) {
        const s = a + w * (i + 0.5),
          r = Math.min(0.7, w * 0.42);
        Z.kit(G.BLANKET, () => {
          K.rod(P(x0 + 1.2, s, -0.05), P(x1 - 1.2, s, -0.05), r, K.C8, r, false);
          K.rod(P(x0 + 1.2, s, -0.05), P(x0 + 0.6, s, -0.05), r, K.C8, r * 0.4);
          K.rod(P(x1 - 1.2, s, -0.05), P(x1 - 0.6, s, -0.05), r, K.C8, r * 0.4);
        });
      }
      for (const f of [0.3, 0.7]) {
        const x = x0 + (x1 - x0) * f;
        panel(G.FRAME, x - 0.15, x + 0.15, a, e, 0.0, { d: 0.6, ch: 0 });
        if (!lod)
          for (let i = 0; i < m; i++) {
            const s = a + w * (i + 0.5),
              r = Math.min(0.7, w * 0.42);
            Z.pipe(G.FRAME, x - 0.12, x + 0.12, s, -0.05, r + 0.05);
          }
      }
    } else {
      const rows = Math.max(1, Math.round((e - a) / 2.6)),
        W = (e - a) / rows,
        n = Math.max(1, Math.round((x1 - x0) / 3.2)),
        L = (x1 - x0 - 0.6) / n;
      for (let r = 0; r < rows; r++)
        for (let i = 0; i < n; i++) {
          const x = x0 + 0.3 + i * L,
            s = a + r * W;
          panel(
            kind === 2 && r === 0 ? G.BLANKET : G.SHIELD,
            x + 0.15,
            x + L - 0.15,
            s + 0.12,
            s + W - 0.12,
            TOP + 0.2,
            { d: 0.95, ch: 0.1, tag: 4, age: age(x), side: G.EDGE },
          );
        }
    }
    for (const x of [x0, x1 - 0.25]) panel(G.FRAME, x, x + 0.25, s0, s1, TOP + 0.15, { d: 0.9 });
    for (const s of [s0, s1 - 0.2]) panel(G.FRAME, x0, x1, s, s + 0.2, TOP + 0.15, { d: 0.9 });
  }
  function longeron(x0, x1, s, w = 1.2, h = 0.7) {
    for (const [a, c, d, e] of Z.cut([x0, x1, s - w / 2, s + w / 2])) {
      if (e - d < w - 0.01 || c - a < 4) continue;
      reserve(a, c, d, e);
      Z.fair(G.SHIELD, a, c, d, e, h, 2.5, 0.3, { tag: 5, age: age(a), lo: -0.3 });
    }
  }
  function joint(x, c0, c1) {
    for (let c = c0; c < c1; c++)
      for (const r of Z.cut([x - 0.8, x + 0.8, S(c), S(c + 1)])) {
        if (r[1] - r[0] < 1.59) continue;
        reserve(...r);
        panel(G.FRAME, r[0] + 0.2, r[1] - 0.2, r[2], r[3], TOP + 0.3, { d: 1.05, ch: 0.15, tag: 6 });
      }
  }
  if (lod < 2) {
    const f1 = front(1);
    raceway(f1 + 5, xE - 1.5, S(2) - 2.3, 2.0, [
      [xF - 12, 6],
      [xF + 12, 6],
    ]);
    raceway(E[1] + 3, xE - 1.5, S(5) + 2.0, 2.6, [
      [E[4], 8],
      [E[9] + 2, 10],
      [xF + 6, 6],
    ]);
    raceway(E[2], xE - 2, S(11) + 6, 2.8, [
      [E[6], 8],
      [E[11], 8],
    ]);
    raceway(E[2], xE - 2, S(14) + 9.5, 2.4, [[E[7], 8]]);
    joint(xF, 0, 18);
    joint(E[7], 5, 15);
    joint(E[3], 5, 15);
    longeron(front(17) + 24, xE - 2, S(18) - 0.2);
    longeron(front(16) + 10, xF - 1, S(16) + 0.3);
    longeron(E[2], xE - 2, S(12) + 0.2);
    longeron(E[2], xE - 2, S(10) + 0.2);
    longeron(E[3], xE - 2, S(7) - 0.4);
    bay(f1 + 14, f1 + 27, S(0) + 2.0, S(0) + 9.0, 2);
    radiators(xF + 3, xE - 3, S(0) + 6.6, S(0) + 11.6, 0.7);
    bay(xF + 3.5, xF + 14.5, S(3) + 0.6, S(3) + 6.4, 1);
    radiators(E[7] + 1.5, E[9] + 6, S(5) + 6.0, S(5) + 12.8, 0.7);
    bay(xF + 6, xF + 22, S(5) + 6.4, S(5) + 13.4, 0);
    radiators(E[10], E[12] + 6, S(15) + 1.5, S(15) + 6.5, 0.7);
    radiators(E[3] + 2, E[7] - 2, S(12) + 3.5, S(12) + 11);
    bay(E[9], E[11], S(12) + 2.5, S(12) + 8, 1);
    radiators(E[4], E[7] - 2, S(6) + 8, S(6) + 14.5, 0.7);
    bay(E[8], E[9] + 6, S(9) + 2, S(9) + 9, 2);
    radiators(E[4], E[7] - 2, S(7) + 1, S(7) + 8, 0.7);
  }
  //
  for (let c = 0; c < NCOL; c++)
    for (const [x0, x1, adv] of Z.runs(c)) {
      const s0 = S(c),
        s1 = S(c + 1),
        W = s1 - s0;
      const lower = c >= 6 && c <= 9,
        flank = c >= 2 && c <= 4;
      let xa = x0;
      if (adv) {
        xa = x0 + 1.4;
        const lead = flank ? 1.2 : 6.5;
        if (lod === 0 && lead > 3) {
          //
          for (let s = s0 + 2; s < s1 - 1; s += 4)
            panel(G.BARE, xa, xa + lead, s - 0.12, s + 0.12, -0.3, { d: 0.32, ch: 0 });
          panel(G.BARE, xa + lead * 0.5 - 0.1, xa + lead * 0.5 + 0.1, s0 + 0.2, s1 - 0.2, -0.36, { d: 0.26, ch: 0 });
        }
        xa += lead;
      }
      const st = Z.stations(xa, x1, 1);
      const rows = lod === 2 ? 1 : Math.max(1, Math.round(W / (lod ? 7 : 4.0)));
      for (let i = 0; i < st.length - 1; i++) {
        const a = st[i],
          e = st[i + 1],
          xm = (a + e) / 2;
        const crew =
          (xm > xF && (c === 1 || c === 4 || c === 13 || c === 17)) || ((c === 10 || c === 13) && xm > E[2] && xm < xF);
        const g = crew ? G.BLANKET : lower ? G.LOWER : G.SHIELD;
        const h = TOP + (xm > xF ? 0.06 : xm > E[7] ? 0 : xm > E[3] ? 0.1 : 0);
        const mod = lod ? 1 : crew ? 2 : 2;
        for (let r = 0; r < rows; r++) {
          const p = s0 + (W * r) / rows,
            q = s0 + (W * (r + 1)) / rows;
          for (let m = 0; m < mod; m++) {
            const a2 = a + ((e - a) * m) / mod,
              e2 = a + ((e - a) * (m + 1)) / mod;
            for (const [u0, u1, v0, v1] of lod === 2 ? [[a2, e2, p, q]] : Z.cut([a2, e2, p, q])) {
              const o = {
                d: h - BED,
                ch: 0.06,
                age: age(xm),
                tilt: 0.02,
                side: G.EDGE,
                tag: (i * 3 + r * 5 + c + m * 7) % 11 === 3 ? 1 : 0,
              };
              if (g === G.BLANKET && u1 - u0 > 1.5 && v1 - v0 > 1.5) {
                panel(G.EDGE, u0, u1, v0, v1, -0.08, { d: 0.54, ch: 0 });
                Z.pillow(g, u0 + 0.03, u1 - 0.03, v0 + 0.03, v1 - 0.03, -0.08, 0.34, o);
              } else
                panel(
                  g === G.BLANKET ? G.SHIELD : g,
                  u0 + GAP,
                  u1 - GAP,
                  v0 + GAP,
                  v1 - GAP,
                  lod === 2 ? 0.0 : h,
                  lod === 2 ? { ...o, d: 0 } : o,
                );
            }
          }
        }
      }
    }
  Z.flush([38, 34, 10][lod]);
}

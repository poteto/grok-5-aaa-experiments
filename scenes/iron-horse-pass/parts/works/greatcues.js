//
//
import * as V from '../../world/geo/vast.js';
import { IN } from './eng.js';
import { TIE_TOP } from './dims.js';
import { MAT, SHAPE, CL, add, mul, mad, nrm, lerp, rng, noise1, UP } from './kit.js';
import { prism } from './masonry.js';
import { strap } from './greatframe.js';

const BTIE_W = 8 * IN,
  BTIE_H = 8 * IN,
  BTIE_HALF = 1.55,
  BTIE_PITCH = 14 * IN;
const WTOP = TIE_TOP + 3 * IN;

export function buildDeck(K) {
  const { W, E, D, C, M, H_, R_, X0, X1, T0, T1, STR_TOP, STR_BOT, SD, SN, SW, GAP, SCW, SC, CAP_TOP } = K;
  const walk = D.walk,
    d0 = X0 - 0.4,
    d1 = X1 + 0.4;
  W.flex = [-1e3, 1];
  K.env = null;
  K.detail = 1;
  let nodes = [d0, ...E.bents.slice(1, -1).map((b) => b.s), d1].sort((a, b) => a - b);
  nodes = nodes.flatMap((x, i) => {
    if (i === nodes.length - 1) return [x];
    const L = nodes[i + 1] - x,
      n = Math.ceil(L / 5.2);
    return Array.from({ length: n }, (_, k) => x + (L * k) / n);
  });
  const ys = STR_TOP - SD / 2,
    deckTone = D.deckTone ?? 1.1,
    JD = K.JD;
  const close = (s) => s < T0 + (D.closeTo ?? 6);
  const onSpan = (a, b) => (a > T0 - 0.1 && b < T1 + 0.1) || K.open.some((q) => a > q.s0 - 0.1 && b < q.s1 + 0.1);
  for (const sd of [-1, 1]) {
    //
    const outer = [];
    for (let i = 0; i < SN; i++) {
      const l = sd * SC + (i - (SN - 1) / 2) * (SW + GAP),
        isOut = i === (sd > 0 ? SN - 1 : 0),
        edge = i === 0 || i === SN - 1;
      for (let k = 0; k < nodes.length - 1;) {
        let n = Math.min(nodes.length - 1, k + (k === 0 && (i + (sd > 0 ? 1 : 0)) % 2 ? 1 : 2));
        if (nodes[n] - nodes[k] > 10.5) n = k + 1;
        const a = nodes[k],
          b = nodes[n],
          sm = (a + b) / 2;
        if (edge) {
          K.at('s' + k + '.' + i + sd, sm);
          const m = M('stringer', C(a + 0.008, l, ys), C(b - 0.008, l, ys), SD, SW, UP, {
            cl: CL.NEAR,
            inner: !isOut,
            skip: 1,
            soot: 0.2,
            tone: deckTone,
          });
          if (isOut) {
            outer.push([a, b, m]);
            K.proxy(C(a, sd * SC, ys), C(b, sd * SC, ys), SD, SCW, UP, m, { ply: [1, 4], gap: GAP });
            K.member(C(a, sd * SC, ys), C(b, sd * SC, ys), 0.55, 'stringer', UP, m.seed);
            K.solid(C(a, sd * SC, ys), C(b, sd * SC, ys), 0.3);
            if (sd > 0 && close(a) && n < nodes.length - 1)
              strap(K, C(b, SC + SCW / 2, ys), H_(b), R_(b), 1.4, 0.26, m, { bolts: 2 });
          }
        }
        k = n;
      }
    }
    //
    if (sd > 0) {
      K.at('pack', 0);
      for (let k = 0; k + 1 < nodes.length; k++) {
        const a = nodes[k],
          b = nodes[k + 1];
        if (!close(a) || b - a < 1.5) continue;
        for (const f of [0.16, 0.5, 0.84]) {
          const s = lerp(a, b, f),
            h = outer.find((q) => s >= q[0] && s <= q[1])?.[2],
            lf = SC + SCW / 2;
          for (const d of [f === 0.5 ? 0 : f < 0.5 ? -1 : 1])
            K.pin(C(s + d * 0.08, lf, ys + d * SD * 0.24), R_(s), h, 0.06);
        }
      }
    }
  }
  K.at('jack', 0);
  const JL = walk * 2.2;
  for (let k = 0; k + 1 < nodes.length; k++) {
    const a = nodes[k],
      b = nodes[k + 1];
    M('jack', C(a + 0.005, JL, STR_TOP - JD / 2), C(b - 0.005, JL, STR_TOP - JD / 2), JD, 0.2, UP, {
      s: a,
      tone: deckTone,
    });
    if (onSpan(a, b)) {
      if (STR_TOP - JD - STR_BOT > 0.03)
        M('block', C(a + 0.4, JL, STR_BOT), C(a + 0.4, JL, STR_TOP - JD), 0.3, 0.24, H_(a), {
          s: a,
          cl: CL.MID,
          keep: [0.3, 0.9],
        });
    } else {
      if (k > 0 || !K.abut) M('block', C(a, JL, CAP_TOP), C(a, JL, STR_TOP - JD), 0.34, 0.3, H_(a), { s: a });
      const iw = SC - SCW / 2;
      if (iw > 0.2)
        M('chock', C((a + b) / 2, -iw, ys), C((a + b) / 2, iw, ys), SD * 0.7, 0.14, UP, { inner: 1, s: a, cl: CL.MID });
    }
  }
  //
  const yc = TIE_TOP - BTIE_H / 2;
  //
  const tw = K.towers[D.stairTower ?? 1];
  const bt = K.towers[D.boothTower ?? 1];
  if (D.booth !== 0) K.boothS = bt.sEnd + bt.dir * (bt.lenT - 2.2);
  E.refuges.push({ s: tw.sEnd + tw.dir * 1.4, sd: -walk, stair: tw });
  const refAt = (s) => E.refuges.find((r) => Math.abs(s - r.s) < 1.4);
  const R = K.at('deck', 0);
  const tieN = Math.floor((d1 - 0.25 - d0) / BTIE_PITCH),
    nP = Math.max(1, Math.round((d1 - d0) / (BTIE_PITCH * 8)));
  const postTie = Array.from({ length: nP + 1 }, (_, k) => Math.round(lerp(1, tieN - 1, k / nP))),
    isPost = new Set(postTie);
  let some;
  const U = rng(4411);
  for (let i = 0; i <= tieN; i++) {
    const s = d0 + 0.15 + i * BTIE_PITCH,
      H = H_(s),
      Rt = R_(s);
    let lw = BTIE_HALF + R.s(0.025),
      lo = BTIE_HALF + R.s(0.025);
    if (D.skin !== 0) {
      lo += U.s(0.06) + (U() < 0.06 ? 0.08 : 0);
      lw += U.s(0.04);
    }
    if (i % 3 === 0 || isPost.has(i)) lw = 2.65;
    const rf = refAt(s);
    if (rf && i % 2 === 0) {
      const ext = rf.stair
        ? 3.6
        : Math.min(
            rf.sd === walk ? 4.5 : 99,
            Math.max(3.6, (rf.b?.via ? rf.b.via.fw(K.CAP_BOT - 2.8) : K.ub(K.CAP_BOT - 2.8)) + 1.6),
          );
      if (rf.sd === walk) lw = ext;
      else lo = ext;
    }
    const c = C(s + R.s(0.01), 0, yc),
      ax = nrm(mad(Rt, H, R.s(0.008)));
    const l0 = walk < 0 ? -lw : -lo,
      l1 = walk < 0 ? lo : lw;
    const tw_ = D.skin !== 0 ? U.r(0.93, 1.08) : 1;
    some = W.beam(mad(c, ax, l0), mad(c, ax, l1), BTIE_H, BTIE_W * tw_, UP, {
      role: 'decktie',
      cl: CL.NEAR,
      shape: SHAPE.TIE,
      creo: 1,
      soot: 0.6,
      s,
      off: (l0 + l1) / 2,
      seed: R(),
      hero: 1,
    });
  }
  const runs = (a, b, ln, phase, fn) => {
    let x = a,
      k = 0;
    while (x < b - 0.05) {
      let n = x + (k++ === 0 ? ln * phase : ln);
      if (b - n < 1.2) n = b;
      fn(x, n);
      x = n;
    }
  };
  runs(d0, d1, 5, 1, (x, n) =>
    W.beam(C(x, 0, yc), C(n, 0, yc), BTIE_H, BTIE_HALF * 2, UP, {
      role: 'proxy',
      cl: CL.FARONLY,
      deckPitch: BTIE_PITCH,
      of: some,
      s: (x + n) / 2,
      hero: 1,
    }),
  );
  K.at('guard', 0);
  //
  const GH = 5 * IN,
    gy = TIE_TOP + GH / 2 - 1.5 * IN,
    GL = 1.36;
  for (const sd of [-1, 1])
    runs(d0, d1, 6.1, sd > 0 ? 0.6 : 1, (x, n) => {
      const m = M('guard', C(x + 0.006, sd * GL, gy), C(n - 0.006, sd * GL, gy), GH, 8 * IN, UP, { soot: 0.4, s: x });
      if (!close(x)) return;
      if (sd < 0) return;
      strap(K, C(n, GL + 4 * IN, gy), H_(n), R_(n), 0.7, 0.08, m);
      //
      for (let i = Math.max(0, Math.ceil((x - d0 - 0.25) / BTIE_PITCH)); i < tieN; i++) {
        const x0 = d0 + 0.25 + i * BTIE_PITCH,
          x1 = x0 + BTIE_PITCH - 0.2;
        if (x1 > n) break;
        W.beam(C(x0, GL, gy - GH / 2 - 0.02), C(x1, GL, gy - GH / 2 - 0.02), 0.045, 8 * IN - 0.004, UP, {
          role: 'dap',
          of: m,
          cl: CL.DETAIL,
          keep: [0.12, 0.85],
          hero: 1,
          shadow: false,
          s: x0,
          shape: SHAPE.TIE,
        });
      }
    });
  //
  K.at('walk', 0);
  for (let k = 0; k < 3; k++)
    runs(d0 - 0.3, d1 + 0.3, 4.6, 0.5 + 0.25 * k, (x, n) => {
      const l = walk * (1.75 + k * 0.265);
      M('plank', C(x + 0.006, l, TIE_TOP + 1.5 * IN), C(n - 0.006, l, TIE_TOP + 1.5 * IN), 3 * IN, 9.8 * IN, UP, {
        walk: k === 1 ? 1 : 0.5,
        s: x,
        cl: CL.NEAR,
        camp: K.R() < 0.07 ? 2 : 0,
      });
    });
  const one = W.parts[W.parts.length - 1];
  runs(d0 - 0.3, d1 + 0.3, 4.6, 1, (x, n) =>
    K.proxy(C(x, walk * 2.015, TIE_TOP + 1.5 * IN), C(n, walk * 2.015, TIE_TOP + 1.5 * IN), 3 * IN, 0.8, UP, one, {
      s: x,
      walk: 0.6,
      ply: [1, 3],
      gap: 0.02,
    }),
  );
  //
  K.at('rail', 0);
  const rl = walk * 2.55,
    ps = (k) => d0 + 0.15 + postTie[k] * BTIE_PITCH;
  const keepR = { keep: [0.4, 0.95], cl: CL.MID, tone: 1.0, silver: 0 };
  //
  const gaps = E.refuges.filter((r) => r.sd === walk).map((r) => [r.s - 1.38, r.s + 1.38, 0]);
  if (K.boothS !== undefined) gaps.push([K.boothS - 1.6, K.boothS + 1.6, 1]);
  const post = (s) => M('railpost', C(s, rl, WTOP - 0.4), C(s, rl, WTOP + 1.02), 0.14, 0.14, H_(s), { s, ...keepR });
  for (const [g0, g1, bo] of gaps)
    if (bo)
      for (const s of [g0, g1]) {
        post(s);
        M('handrail', C(s, rl, WTOP + 1.08), C(s, walk * 3.2, WTOP + 1.08), 0.12, 0.16, UP, { s, ...keepR });
      }
  const rail = (s, e) => {
    if (e - s < 0.1) return;
    M('handrail', C(s, rl, WTOP + 1.07), C(e, rl, WTOP + 1.07), 0.12, 0.16, UP, {
      s,
      still: 1,
      shape: SHAPE.TIE,
      cl: CL.MID,
      keep: [0.4, 0.95],
    });
    M('handrail', C(s, rl + walk * 0.09, WTOP + 0.55), C(e, rl + walk * 0.09, WTOP + 0.55), 0.16, 0.07, UP, {
      s,
      still: 1,
      shape: SHAPE.TIE,
      cl: CL.MID,
      keep: [0.4, 0.95],
    });
  };
  for (let k = 0; k <= nP; k++) {
    const s = ps(k);
    if (!gaps.some((g) => s > g[0] - 0.3 && s < g[1] + 0.3)) post(s);
    if (k < nP) {
      let a = s;
      const e = ps(k + 1);
      const g = gaps.find((g) => g[0] < e && g[1] > s);
      if (g) {
        rail(a, g[0]);
        a = Math.max(a, g[1]);
      }
      rail(a, e);
    }
  }
  E.anchors.walkway = [C(d0, walk * 2, WTOP), C(d1, walk * 2, WTOP)];
  E.anchors.barrels = [];
  for (const r of E.refuges) {
    const sd = r.sd,
      F = K.frameAt(r.s);
    const yf = K.CAP_BOT - 2.8,
      uf = r.stair ? r.stair.fw(yf) : r.b?.via ? r.b.via.fw(yf) : K.ub(yf);
    //
    const sh = r.stair ? 0 : Math.min(r.sd === walk ? 0.9 : 9, Math.max(0, uf + 1.5 - 3.5));
    const P = (a, l, y) => F.P(a, sd * (l + sh), y),
      Q = (a, l, y) => F.P(a, sd * l, y);
    K.at('refuge' + Math.round(r.s), r.s);
    const np = 7 + Math.round(sh / 0.28);
    for (let k = 0; k < np; k++)
      M(
        'plank',
        Q(-1.45, 1.72 + k * 0.28, WTOP - 1.5 * IN),
        Q(1.45, 1.72 + k * 0.28, WTOP - 1.5 * IN),
        3 * IN,
        0.26,
        UP,
        { walk: 0.6 },
      );
    M('jack', P(-1.4, 3.35, STR_TOP - 0.15), P(1.4, 3.35, STR_TOP - 0.15), 0.3, 0.22);
    for (const d of [-1.38, 1.38]) M('jack', Q(d, 1.7, yc), P(d, 3.45, yc), BTIE_H - 0.015, 0.16);
    M('jack', P(-1.46, 3.45, yc), P(1.46, 3.45, yc), BTIE_H - 0.01, 0.18);
    if (sh > 0.2)
      for (const d of [-1.1, 0, 1.1]) M('jack', Q(d, 1.2, STR_TOP - 0.15), P(d, 3.3, STR_TOP - 0.15), 0.3, 0.2);
    if (!r.stair)
      for (const d of [-1, 1])
        M('knee', Q(d * 0.15, Math.min(uf + 0.2, sh + 2.2), yf), P(d * 1.0, 3.35, STR_TOP - 0.28), 0.2, 0.24, F.H, {
          cut1: UP,
        });
    const lo = 3.52;
    const posts = r.stair
      ? [
          [-1.35, lo],
          [1.35, lo],
          [-1.4, 2.6],
          [1.4, 2.6],
        ]
      : [
          [-1.35, lo],
          [0, lo],
          [1.35, lo],
          [-1.4, 2.6],
          [1.4, 2.6],
        ];
    for (const [a, l] of posts) M('railpost', P(a, l, WTOP - 0.4), P(a, l, WTOP + 1.05), 0.12, 0.12, F.H);
    if (r.stair) {
      const d = r.stair.dir;
      M('handrail', P(d * 0.2, lo, WTOP + 1.08), P(d * 1.42, lo, WTOP + 1.08), 0.08, 0.16);
      M('handrail', P(d * 0.2, lo, WTOP + 0.55), P(d * 1.35, lo, WTOP + 0.55), 0.14, 0.06);
      M('railpost', P(d * 0.2, lo, WTOP - 0.4), P(d * 0.2, lo, WTOP + 1.05), 0.12, 0.12, F.H);
    }
    if (!r.stair) {
      M('handrail', P(-1.42, lo, WTOP + 1.08), P(1.42, lo, WTOP + 1.08), 0.08, 0.16);
      M('handrail', P(-1.35, lo, WTOP + 0.55), P(1.35, lo, WTOP + 0.55), 0.14, 0.06);
    }
    for (const d of [-1, 1])
      for (const h of [1.08, 0.55])
        M(
          'handrail',
          P(d * 1.38, 2.55 - sh, WTOP + h),
          P(d * 1.38, lo, WTOP + h),
          h > 1 ? 0.08 : 0.14,
          h > 1 ? 0.16 : 0.06,
        );
    if (sh > 0.6)
      for (const d of [-1, 1])
        M('railpost', Q(d * 1.4, 2.6, WTOP - 0.4), Q(d * 1.4, 2.6, WTOP + 1.05), 0.12, 0.12, F.H);
    const c = P(r.stair ? r.stair.dir * 0.9 : 0.75, 3.0, WTOP);
    W.part(SHAPE.BARREL, MAT.WOOD, c, UP, F.H, 0.9, 0.31, 0.31, { role: 'barrel', age: 0.75, cl: CL.MAIN, s: r.s });
    E.anchors.barrels.push(add(c, [0, 0.9, 0]));
    if (!r.stair) {
      W.part(SHAPE.BARREL, MAT.WOOD, P(0.05, 3.1, WTOP), UP, F.R, 0.9, 0.31, 0.31, {
        role: 'barrel',
        age: 0.6,
        cl: CL.MAIN,
        s: r.s,
      });
      const hook = P(-0.8, 3.42, WTOP + 1.0);
      W.part(SHAPE.BUCKET, MAT.IRON, [hook[0], hook[1] - 0.56, hook[2]], UP, F.H, 0.32, 0.16, 0.16, {
        cl: CL.MAIN,
        hang: 1,
        s: r.s,
      });
    }
  }
  W.flex = null;
  E.deck = {
    halfWidth: BTIE_HALF,
    top: TIE_TOP,
    thickness: BTIE_H,
    ties: { pitch: BTIE_PITCH, width: BTIE_W },
    s0: d0,
    s1: d1,
    stringerBottom: STR_BOT,
    stringers: [SC - SCW / 2, SC + SCW / 2],
    walkway: { lat: walk * 2.0, halfWidth: 0.4, top: WTOP },
  };
}

export function buildCues(K) {
  K.env = null;
  K.detail = 0;
  K.W.flex = null;
  if (K.D.stair !== 0) stair(K);
  hut(K);
  if (K.D.booth !== 0) booth(K);
  telegraph(K);
  K.detail = 1;
}

//
function stair(K) {
  const { M, E, D } = K,
    r = E.refuges.find((q) => q.stair);
  if (!r) return;
  const t = r.stair,
    sd = r.sd,
    F = t.F,
    sm = r.s,
    fr = t.fr;
  const off = fr.oL + 0.75; //
  const W_ = 0.95;
  const L = (y, o) => sd * (t.fw(y) + off + o);
  //
  const eR = 1,
    run = Math.min(D.stairRun ?? 6, t.lenT - 3);
  const xa = (y) => t.fx(0, Math.min(y, K.CAP_BOT)) + 1.3,
    xb = (y) => xa(y) + run;
  const eFoot = t.dir > 0 ? 0 : t.nb,
    eFar = t.dir > 0 ? Math.min(t.nb, Math.ceil(eR)) : Math.max(0, t.nb - Math.ceil(eR));
  const foot = Math.max(fr.feet[eFoot].foot, fr.feet[eFar].foot);
  const lines = [WTOP, ...fr.L.slice(1).filter((y) => y >= foot - 0.01)];
  const levels = [WTOP];
  for (let i = 1; i < lines.length; i++) {
    const h = lines[i - 1] - lines[i],
      n = Math.max(1, Math.round(h / (D.stairRise ?? 5)));
    for (let j = 1; j <= n; j++) levels.push(lines[i - 1] - (h * j) / n);
  }
  const o = { camp: 0, skip: 1, tone: D.stairTone ?? 1.0, silver: -0.05 };
  const small = { ...o, cl: CL.MID, keep: [0.4, 0.95], shape: SHAPE.TIE };
  const P = (x, l, y) => t.P(x, sd * l, y);
  for (let i = 0; i < levels.length; i++) {
    const y = levels[i];
    K.at('stair' + i, sm);
    const fwd = i % 2 === 0,
      x = fwd ? xa(y) : xb(y),
      dirx = fwd ? 1 : -1;
    const l0 = t.fw(y) + 0.6,
      l1 = t.fw(y) + off + W_ + 0.08;
    const lx0 = x - dirx * 1.1,
      lx1 = x + dirx * 0.1;
    const a = Math.min(lx0, lx1),
      b = Math.max(lx0, lx1);
    const rail = (p, q) => {
      M('handrail', p(1.0), q(1.0), 0.08, 0.1, UP, small);
    };
    const post = (xx, ll) => M('railpost', P(xx, ll, y - 0.3), P(xx, ll, y + 1.0), 0.11, 0.11, F.H, small);
    const at = (xx, ll) => (h) => P(xx, ll, y + h);
    if (i === 0) {
      //
      const g0 = 3.5,
        g1 = l1;
      M('plank', P(a, (g0 + g1) / 2, y - 0.04), P(b, (g0 + g1) / 2, y - 0.04), 0.08, g1 - g0, UP, o);
      M('jack', P(a, g1 - 0.1, y - 0.22), P(b, g1 - 0.1, y - 0.22), 0.28, 0.16, UP, o);
      for (const xx of [a + 0.15, b - 0.15])
        M('knee', P(xx, t.fw(y - 4) + 0.3, y - 4), P(xx, g1 - 0.15, y - 0.3), 0.2, 0.2, F.H, o);
      post(a, g1);
      post(b, g1);
      post(a, g0);
      rail(at(a, g1), at(b, g1));
      rail(at(a, g0), at(a, g1));
    } else {
      M('plank', P(a, (l0 + l1) / 2, y - 0.06), P(b, (l0 + l1) / 2, y - 0.06), 0.12, l1 - l0, UP, {
        ...o,
        shape: SHAPE.TIE,
      });
      M('knee', P(x - dirx * 0.5, t.fw(y - 2) + 0.2, y - 2), P(x - dirx * 0.5, l1 - 0.2, y - 0.12), 0.18, 0.18, F.H, {
        ...o,
        shape: SHAPE.TIE,
      });
      post(a, l1);
      post(b, l1);
      rail(at(a, l1), at(b, l1));
      rail(at(lx0, l0 + 0.2), at(lx0, l1));
    }
    if (i === levels.length - 1) break;
    const y2 = levels[i + 1],
      x2 = fwd ? xb(y2) : xa(y2);
    const S = (f, q, h = 0) => {
      const yy = lerp(y, y2, f);
      return t.P(lerp(x, x2, f), L(yy, q), yy + h);
    };
    for (const q of [0.05, W_ - 0.05])
      M('jack', S(0, q, -0.15), S(1, q, -0.15), 0.32, 0.12, UP, { ...o, shape: SHAPE.TIE });
    //
    const n = Math.round((y - y2) / 0.24);
    let tr;
    for (let j = 1; j < n; j++)
      tr = M('plank', S(j / n, 0.05, 0), S(j / n, W_ - 0.05, 0), 0.06, 0.28, UP, {
        ...o,
        cl: CL.NEAR,
        shape: SHAPE.TIE,
      });
    K.proxy(S(0, W_ / 2, -0.05), S(1, W_ / 2, -0.05), 0.14, W_, UP, tr);
    M('handrail', S(0, W_, 1.0), S(1, W_, 1.0), 0.1, 0.1, UP, { ...o, shape: SHAPE.TIE });
    for (const f of [0.33, 0.66]) M('railpost', S(f, W_, -0.1), S(f, W_, 1.0), 0.1, 0.1, F.H, small);
  }
  //
  if (D.stairPosts)
    for (const X of [(y) => xa(y) - 1.0, (y) => xb(y) + 1.0])
      for (let i = 1; i + 1 < lines.length; i++) {
        const y = lines[i],
          y2 = lines[i + 1];
        M('post', t.P(X(y2), L(y2, W_ + 0.02), y2), t.P(X(y), L(y, W_ + 0.02), y), 0.2, 0.2, F.H, {
          ...o,
          shape: SHAPE.TIE,
        });
      }
  E.anchors.stairHead = P(xa(WTOP) - 0.5, 4, WTOP);
}

//
function hut(K) {
  const { W, E, site } = K,
    cue = V.CUES?.hut || { s: K.X0 - 8, lat: -9 };
  const hu = 1.9,
    hv = 1.5,
    wall = 2.5,
    rise = 1.3;
  const sd = Math.sign(cue.lat) || -1;
  let best = null;
  for (let ds = -10; ds <= 3; ds += 1.5)
    for (const dl of [-1.5, 0, 1.5, 3, 4.5, 6]) {
      const s = Math.min(cue.s + ds, K.X0 - 6),
        l = sd * Math.max(6.5, Math.abs(cue.lat) + dl);
      let lo = 1e9,
        hi = -1e9;
      for (const i of [-1, 0, 1])
        for (const j of [-1, 0, 1]) {
          const g = site.g(s + i * hu, l + j * hv);
          lo = Math.min(lo, g);
          hi = Math.max(hi, g);
        }
      const sc = (hi - lo) * 2 + Math.abs(hi - site.rail(s) + 0.6) * 0.6 + Math.abs(ds) * 0.12 + Math.abs(dl - 3) * 0.2;
      if (!best || sc < best.sc) best = { s, l, lo, hi, sc };
    }
  const { s, l } = best,
    f = site.F(s),
    o = site.P(s, l, 0),
    R = rng(515);
  const U = f.H,
    Vv = mul(f.R, -sd),
    y0 = best.hi + 0.35;
  const P = (u, v, y) => {
    const p = mad(mad(o, U, u), Vv, v);
    p[1] = y0 + y;
    return p;
  };
  const op = (q) => ({ s, lineside: true, flex: null, ...q });
  const tim = (a, b, w, d, hint = UP, q) =>
    W.beam(a, b, w, d, hint, op({ age: R.r(0.6, 1), wear: 0.7, warp: 0.3, gnd: y0 - 0.5, ...q }));
  const tr = (a, b, w = 0.14, d = 0.05, hint = UP) => W.beam(a, b, w, d, hint, op({ mat: MAT.PAINT, paint: 2 }));
  prism(W, {
    key: 'hut2',
    o,
    U,
    V: Vv,
    poly: [
      [-hu, -hv],
      [hu, -hv],
      [hu, hv],
      [-hu, hv],
    ],
    top: y0,
    s,
    batter: 0.04,
    course: 0.3,
    noCoping: true,
    embed: 1.2,
    relief: 2,
  });
  W.beam(P(-hu, 0, wall / 2), P(hu, 0, wall / 2), wall, hv * 2, UP, op({ mat: MAT.CLAD, gnd: y0 - 0.4 }));
  const Mh = W.mesh('hut2', 0, true);
  for (const e of [-1, 1]) {
    const pts = [
      [e * hu, -hv, wall],
      [e * hu, hv, wall],
      [e * hu, 0, wall + rise * 0.97],
    ];
    Mh.face(
      pts.map((p) => P(...p)),
      mul(U, e),
      pts.map((p) => [p[0] + p[1], -p[2]]),
      [MAT.CLAD, 1, 0, 0],
      [1, R(), 0],
    );
  }
  for (const e of [-1, 1]) {
    const ov = 0.45,
      sl = rise / hv,
      b = [e * (hv + ov), wall - ov * sl],
      n = nrm(add(mul(Vv, e * sl), UP)),
      ru = hu + 0.4;
    W.beam(
      mad(P(-ru, b[0] / 2, (wall + rise + b[1]) / 2), n, 0.08),
      mad(P(ru, b[0] / 2, (wall + rise + b[1]) / 2), n, 0.08),
      0.12,
      Math.hypot(b[0], b[0] * sl) + 0.08,
      n,
      op({ mat: MAT.CLAD, roof: 1, gnd: y0 }),
    );
    tr(P(-ru, b[0], b[1] - 0.02), P(ru, b[0], b[1] - 0.02), 0.16, 0.05);
    for (const k of [-1, 1]) tr(P(k * hu, e * hv, 0), P(k * hu, e * hv, wall), 0.16, 0.16, U);
  }
  const win = (c, A, N, w = 0.8, h = 0.95) => {
    const c0 = mad(c, N, 0.02),
      c1 = mad(c0, N, 0.03);
    W.beam(mad(c0, A, -w / 2), mad(c0, A, w / 2), h, 0.03, UP, op({ mat: MAT.PANE }));
    for (const k of [-1, 1]) {
      tr(
        add(mad(c1, A, k * (w / 2 + 0.05)), [0, -h / 2, 0]),
        add(mad(c1, A, k * (w / 2 + 0.05)), [0, h / 2, 0]),
        0.1,
        0.05,
        A,
      );
      tr(
        add(mad(c1, A, -w / 2 - 0.12), [0, k * (h / 2 + 0.05), 0]),
        add(mad(c1, A, w / 2 + 0.12), [0, k * (h / 2 + 0.05), 0]),
        0.1,
        0.06,
      );
    }
    tr(mad(c1, A, -w / 2), mad(c1, A, w / 2), 0.04, 0.03);
  };
  win(P(-0.9, hv, 1.5), U, Vv);
  win(P(hu, 0, 1.5), Vv, U);
  win(P(-hu, 0, 1.5), Vv, mul(U, -1));
  win(P(0.4, -hv, 1.5), U, mul(Vv, -1));
  const du = 0.7;
  W.beam(P(du - 0.45, hv + 0.02, 1.02), P(du + 0.45, hv + 0.02, 1.02), 2.0, 0.05, UP, op({ mat: MAT.PAINT, paint: 1 }));
  for (const k of [-1, 1]) tr(P(du + k * 0.5, hv + 0.04, 0), P(du + k * 0.5, hv + 0.04, 2.05), 0.1, 0.06, U);
  tr(P(du - 0.58, hv + 0.04, 2.08), P(du + 0.58, hv + 0.04, 2.08), 0.12, 0.06);
  //
  tim(P(-hu, hv + 0.6, -0.05), P(hu, hv + 0.6, -0.05), 0.1, 1.2, UP, { walk: 0.5, warp: 0 });
  for (const u of [-hu + 0.1, hu - 0.1]) {
    const p = P(u, hv + 1.1, -0.1);
    tim([p[0], site.gh(p[0], p[2]) - 0.5, p[2]], p, 0.18, 0.18, U);
  }
  //
  const su = -1.0,
    sv = -0.6,
    ry = wall + rise * 0.6,
    top = wall + rise + 1.0;
  W.rod(P(su, sv, ry - 0.3), P(su, sv, top), 0.11, op({ cast: 1 }));
  W.part(SHAPE.ROD, MAT.IRON, P(su, sv, top + 0.08), UP, U, 0.14, 0.2, 0.2, op({ taper: 0.9 }));
  //
  for (const [u, v] of [
    [hu + 0.5, 0.9],
    [hu + 0.55, 0.2],
  ]) {
    const p = P(u, v, 0);
    p[1] = site.gh(p[0], p[2]) - 0.03;
    W.part(SHAPE.BARREL, MAT.WOOD, p, UP, U, 0.9, 0.31, 0.31, op({}));
  }
  {
    const c = P(-hu - 1.2, 0, 0),
      g = site.gh(c[0], c[2]);
    for (let k = 0; k < 4; k++)
      for (let i = 0; i < 3; i++) {
        const q = P(-hu - 0.7 - i * 0.32, 0, 0);
        q[1] = g + 0.15 + k * 0.3;
        tim(mad(q, Vv, -1.4 + R.s(0.1)), mad(q, Vv, 1.4 + R.s(0.1)), 0.29, 0.29, UP, {
          age: R.r(0.1, 0.35),
          gnd: g - 1,
        });
      }
  }
  W.foot.push({ c: P(-0.4, 0.5, 0), U, V: Vv, hu: hu + 1.8, hv: hv + 1.4 });
  E.anchors.watchHut = P(0, 0, 0);
  E.anchors.watchStove = P(su, sv, top + 0.2);
  E.hutSpot = { s, l, r: 5 };
  K.hutDrop = P(hu, 0.4, wall - 0.2);
}

//
function booth(K) {
  const { W, E, M, D } = K,
    t = K.towers[D.boothTower ?? 1],
    sd = D.walk;
  const s = t.sEnd + t.dir * (t.lenT - 2.2),
    F = K.frameAt(s);
  K.at('booth', s);
  const P = (a, l, y) => F.P(a, sd * l, y);
  const op = (q) => ({ s, lineside: true, flex: null, ...q });
  const l0 = 2.9,
    l1 = 4.9,
    hu = 1.3,
    lc = (l0 + l1) / 2,
    wall = 2.3,
    y = WTOP;
  M('plank', P(-1.7, 3.65, y - 0.05), P(1.7, 3.65, y - 0.05), 0.1, 3.0, UP);
  for (const a of [-1.5, 0, 1.5]) {
    M('jack', P(a, 1.2, y - 0.3), P(a, 5.2, y - 0.3), 0.3, 0.22);
    M('knee', P(a, t.fw(-5.5) + 0.3, -5.5), P(a, 4.9, y - 0.45), 0.22, 0.24, F.H);
  }
  W.beam(
    P(-hu, lc, y + wall / 2),
    P(hu, lc, y + wall / 2),
    wall,
    l1 - l0,
    UP,
    op({ mat: MAT.CLAD, gnd: F.o[1] - 0.3 }),
  );
  const tr = (a, b, w = 0.12, d = 0.05, hint = UP) => W.beam(a, b, w, d, hint, op({ mat: MAT.PAINT, paint: 2 }));
  //
  const rise = 0.5,
    sl = rise / (l1 - l0),
    n = nrm(add(mul(F.R, sd * sl), UP));
  const ry = (l) => y + wall + (rise * (l1 - l)) / (l1 - l0);
  W.beam(
    P(-hu, lc, y + wall + 0.12),
    P(hu, lc, y + wall + 0.12),
    0.3,
    l1 - l0 - 0.3,
    UP,
    op({ mat: MAT.CLAD, gnd: F.o[1] - 0.3 }),
  );
  W.beam(
    P(-hu - 0.35, lc, ry(lc) + 0.1),
    P(hu + 0.35, lc, ry(lc) + 0.1),
    0.12,
    l1 - l0 + 0.8,
    n,
    op({ mat: MAT.CLAD, roof: 1, gnd: F.o[1] }),
  );
  for (const a of [-hu, hu]) for (const l of [l0, l1]) tr(P(a, l, y), P(a, l, y + wall), 0.14, 0.14, F.H);
  const win = (c, A, N, w = 1.1, h = 0.8) => {
    const c0 = mad(c, N, 0.02),
      c1 = mad(c0, N, 0.03);
    W.beam(mad(c0, A, -w / 2), mad(c0, A, w / 2), h, 0.03, UP, op({ mat: MAT.PANE }));
    for (const k of [-1, 1]) {
      tr(
        add(mad(c1, A, k * (w / 2 + 0.05)), [0, -h / 2, 0]),
        add(mad(c1, A, k * (w / 2 + 0.05)), [0, h / 2, 0]),
        0.1,
        0.05,
        A,
      );
      tr(
        add(mad(c1, A, -w / 2 - 0.1), [0, k * (h / 2 + 0.05), 0]),
        add(mad(c1, A, w / 2 + 0.1), [0, k * (h / 2 + 0.05), 0]),
        0.1,
        0.06,
      );
    }
    tr(add(c1, [0, -h / 2, 0]), add(c1, [0, h / 2, 0]), 0.04, 0.04, A);
  };
  win(P(0, l0, y + 1.5), F.H, mul(F.R, -sd), 1.5);
  win(P(0, l1, y + 1.5), F.H, mul(F.R, sd), 1.3);
  win(P(hu, lc, y + 1.5), F.R, F.H, 0.9);
  win(P(-hu, lc, y + 1.5), F.R, mul(F.H, -1), 0.9);
  W.rod(P(0.7, l1 - 0.4, ry(l1 - 0.4)), P(0.7, l1 - 0.4, y + wall + 1.3), 0.09, op({ cast: 1 }));
  W.part(SHAPE.BARREL, MAT.WOOD, P(2.3, 2.1, y), UP, F.H, 0.9, 0.31, 0.31, op({}));
  E.anchors.booth = P(0, lc, y);
  K.boothS = s;
}

//
function telegraph(K) {
  const { W, E } = K;
  E.bridgePoles = [];
  E.stringAcross = (west) => {
    if (K.hutDrop && west.length) W.wires.push({ a: west[west.length - 1].pins[0], b: K.hutDrop, r: 0.006, sag: 0.3 });
  };
}

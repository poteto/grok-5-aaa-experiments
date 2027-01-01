import { LAYOUT as L, MOLE_LEN, moleWorld, moleLocal } from '../../teams/geometry/share.js';
import { MAT, rng, clamp, mix, ss, n2, attr, poly, hexa, bond, outline, norm } from './quay-kit.js';
import { LOD, stone, block, wall, wallStone, makeBeds, core, cavity, planLifts, liftWall } from './quay-stone.js';
import { wedge, drift } from './quay-key.js';
import { bollard, wallRing, deckRing, ladder, iron } from './quay-iron.js';

const M = L.mole,
  HW = M.halfWidth,
  PT = M.parapet,
  BED = -20;
const HW2 = Math.min(HW * 1.08, M.headR),
  END = MOLE_LEN + M.headR - 0.4,
  CR = HW2 - 0.01,
  S_IN = -6;
const P0 = 7.5;
const COPE = 0.62,
  CW = 1.25,
  REF = M.y - 0.05 - COPE;

const flare = (s) => mix(HW, HW2, ss(MOLE_LEN - 12, MOLE_LEN - 1, s));
const [jS, jT] = moleLocal(...L.quay.poly[4]);
const leeHW = (s) => (s < 11 ? mix(-jT, HW, ss(jS + 1.2, 10.5, s)) : flare(s));
const seaHW = (s) => flare(s);

const HOLLOWS = [
  [17, -1.5, 3.5, 2.4, 0.07],
  [29.5, 0.2, 4.5, 2.6, 0.09],
  [40, -2.6, 3, 2.2, 0.06],
  [45.5, 0.5, 2.5, 2.2, 0.05],
];
const DRAINS = [24, 41.5];
const SAGS = [
  [13.5, 0.08, 1.6],
  [31, 0.1, 2.4],
  [36.5, 0.06, 1.2],
  [45, 0.07, 1.8],
];
export function moleDeck(s, t) {
  let y = M.y + 0.03 - 0.014 * (HW - PT - t);
  y += 0.02 * n2(s * 0.11, t * 0.2 + 3);
  for (const [a, b, ra, rb, d] of HOLLOWS) y -= d * Math.exp(-(((s - a) / ra) ** 2 + ((t - b) / rb) ** 2));
  for (const d of DRAINS) y -= 0.06 * Math.exp(-(((s - d) / 2.2) ** 2)) * ss(0, -4.5, t);
  for (const [d, k, w] of SAGS) y -= k * Math.exp(-(((s - d) / w) ** 2)) * ss(1.5, -4.5, t);
  return y;
}
export function quayDeck(x, z) {
  return (
    L.quay.y +
    0.04 -
    0.01 * (z - 12) +
    0.02 * n2(x * 0.17 + 9, z * 0.17) -
    0.05 * Math.exp(-(((x - 5) / 2.5) ** 2 + ((z - 15) / 1.8) ** 2))
  );
}
export function deckAt(x, z) {
  const [s, t] = moleLocal(x, z);
  const k = ss(1, 9, s);
  return mix(quayDeck(x, z), moleDeck(s, t), k);
}
const deckM = (s, t) => {
  const [x, z] = moleWorld(s, t);
  return deckAt(x, z);
};
const W3 = (s, t, y) => {
  const [x, z] = moleWorld(s, t);
  return [x, y, z];
};

const QZ = L.quay.poly[3][1],
  QB = 0.16;
const ST = { x0: 1.4, x1: 12.2, zIn: QZ - 1.25, yTop: 6.45, go: 0.29, n: 31 };
ST.rise = (ST.yTop + 1.0) / ST.n;
ST.foot = ST.yTop - ST.rise * ST.n;
const qOff = (y) => (M.y - Math.min(y, M.y + 0.2)) * QB;
const stepTop = (x) => {
  const i = Math.floor((ST.x1 - x) / ST.go);
  return ST.yTop - ST.rise * clamp(i + 1, 1, ST.n);
};

export function buildMoleQuay(C) {
  const R = C.R,
    g = C.g;
  const QE = L.quay.poly[2],
    QS = L.quay.poly[3];
  const pts = [QE, QS, [ST.x1, QZ], [ST.x0, QZ], L.quay.poly[4]];
  for (let s = jS + 1.2; s < 11; s += 1) pts.push(moleWorld(s, -leeHW(s)));
  for (let s = 11; s < END - CR - 0.5; s += s < 33 && s > 12 ? 3 : 1.5) pts.push(moleWorld(s, -leeHW(s)));
  const arc = (cs, ct, a0) => {
    for (let i = 0; i <= 12; i++) {
      const a = a0 + ((i / 12) * Math.PI) / 2;
      pts.push(moleWorld(cs + Math.sin(a) * CR, ct - Math.cos(a) * CR));
    }
  };
  arc(END - CR, -(HW2 - CR), 0);
  arc(END - CR, HW2 - CR, Math.PI / 2);
  for (let s = END - CR - 1.5; s > S_IN; s -= s < 33 ? 3 : 1.5) pts.push(moleWorld(s, seaHW(s)));
  pts.push(moleWorld(S_IN, HW));
  const O = outline(
    pts.filter((p, i, a) => i === 0 || Math.hypot(p[0] - a[i - 1][0], p[1] - a[i - 1][1]) > 0.2),
    false,
  );
  const sOf = (x, z) => {
    let best = 1e9,
      bs = 0;
    for (let i = 0; i < O.pts.length - 1; i++) {
      const [ax, az] = O.pts[i],
        [tx, tz, l] = O.seg[i],
        u = clamp((x - ax) * tx + (z - az) * tz, 0, l),
        d = Math.hypot(x - ax - tx * u, z - az - tz * u);
      if (d < best) {
        best = d;
        bs = O.acc[i] + u;
      }
    }
    return bs;
  };
  const sM = (s, t) => sOf(...moleWorld(s, t));
  const oCorner = sOf(...QS),
    oS1 = sOf(ST.x1, QZ),
    oS0 = sOf(ST.x0, QZ),
    oJ = sOf(...L.quay.poly[4]);
  const oTip = sM(END, 0),
    oP0 = sM(P0, HW);
  const oP1 = sM(END - CR + CR * 0.8, CR * 0.6);
  const offAt = (o, y) => (M.y - Math.min(y, M.y + 0.2)) * mix(QB, M.batter, ss(oJ - 2, oJ + 6, o));
  const beds = makeBeds(R, REF, -7, 0.6, -2.5, 0.4),
    up = [[REF, REF + COPE]];
  const oHit = sM(32, HW),
    oFix = sM(17, HW),
    oFix2 = sM(31.5, -HW),
    oLeeD = sM(16, -HW),
    oHeadD = sM(END - 0.8, 3);
  const patch = (o, y, oc, yc, rw, rh, k) => {
    const j = (((k * 7) % 5) - 2) * 0.3,
      t = 1 - (0.35 * Math.abs(y - yc)) / rh;
    return Math.abs(y - yc) < rh && Math.abs(o - oc + (y - yc) * 0.5) < rw * t + j;
  };
  const dmgAt = (o, y) =>
    Math.max(
      1 - Math.hypot((o - oHit) / 6, (y - 4.2) / 3.2),
      0.9 - Math.hypot((o - oLeeD) / 3, (y - 2.2) / 1.8),
      0.9 - Math.hypot((o - oHeadD) / 3, (y - 3.2) / 2),
    );
  const style = (o, y, ci) => {
    const s = pick(o, y, ci);
    return typeof s === 'string' ? s : { ...s, tone: age(o, y) };
  };
  const pick = (o, y, ci) => {
    if (y < -2.6) return 'deep';
    const sea = o > oTip - 5;
    if (y < -0.8) return { cheap: true, st: sea ? 'sea' : 'wall' };
    if (
      patch(o, y, oFix, 3.9, 3.6, 1.9, ci + 1) ||
      patch(o, y, oFix2, 3.4, 3.0, 1.6, ci + 2) ||
      patch(o, y, oCorner + 1.2, 3.0, 1.2, 1.0, ci) ||
      patch(o, y, oS0 + 8, 4.6, 1.6, 0.9, ci)
    )
      return 'fix';
    const dm = dmgAt(o, y) + 0.4 * n2(o * 0.7, y * 0.9 + 4);
    if (dm > 0.4 && R() < dm) return { st: 'dmg', push: 0.02 };
    if (dm > 0) return { st: 'sea', dmg: 1.6 };
    if (R() < 0.025) return { st: sea ? 'sea' : 'wall', push: 0.05, dmg: 1.5 };
    const wz = clamp(0.5 + n2(o * 0.13 + 7, y * 0.2));
    return { st: sea || o > oJ ? 'sea' : 'wall', dmg: (sea ? 0.6 : 0.45) + 0.9 * wz };
  };
  const scY = beds[0];
  const scuppers = DRAINS.map((s) => ({ o: sM(s, -leeHW(s)) }));
  const holes = scuppers.map((q) => ({ s0: q.o - 0.3, s1: q.o + 0.3, y0: scY[0], y1: scY[1] }));
  const lifts = planLifts(R, beds[0], -7, [
    sM(12, -HW),
    sM(21, -HW),
    sM(34, -HW),
    sM(END - 3.5, -4.5),
    sM(39, HW),
    sM(25.5, HW),
    sM(13, HW),
  ]);
  const breach = (o, y, rows, above = []) => {
    const l = lifts.lifts.find((q) => y <= q.top && y > q.bot);
    if (!l) return;
    let c = 0;
    while (c < l.cuts.length && o > l.cuts[c]) c++;
    const L0 = c ? l.cuts[c - 1] + 0.4 : -1e9,
      L1 = c < l.cuts.length ? l.cuts[c] - 0.4 : 1e9,
      col = l.cols[c];
    const k = 0;
    const hs = rows
      .slice(0, col.length)
      .map(([d, w], i) => ({
        s0: Math.max(L0, o + d - w / 2),
        s1: Math.min(L1, o + d + w / 2),
        y0: col[k + i][0],
        y1: col[k + i][1],
      }))
      .filter((h) => h.s1 - h.s0 > 0.5);
    hs.unshift(...above);
    const Dp = above.length ? 0.5 : 0.35;
    hs.forEach((h, i) => {
      holes.push(h);
      cavity(C, O, h.s0, h.s1, h.y0, h.y1, offAt, Dp, hs[i + 1], hs[i - 1]);
    });
  };
  const top = [
    { s0: oHit - 2.3, s1: oHit + 2.0, y0: REF, y1: REF + COPE },
    { s0: oHit - 1.6, s1: oHit + 1.5, y0: beds[0][0], y1: beds[0][1] },
  ];
  breach(
    oHit + 0.1,
    4.5,
    [
      [0.1, 2.3],
      [0.5, 1.3],
    ],
    top,
  );
  breach(oLeeD, 1.8, [
    [0, 1.5],
    [0.4, 2.1],
    [0.7, 1.1],
  ]);
  const common = { beds, offAt, bot: -6.5, style, mean: 1.6, core: false, top: REF, jump: 0.08 };
  wall(C, O, { ...common, s0: 0, s1: oS1, top: REF });
  beds.forEach(([y0, y1], ci) => {
    const endX = (y) => (y < ST.foot - 0.2 ? ST.x0 : ST.x1 - Math.floor((ST.yTop - 0.2 - y) / ST.rise) * ST.go + 0.1);
    const xa = Math.max(ST.x0, endX(y1)),
      b = xa <= ST.x0 ? oS0 : sOf(xa, QZ);
    if (b - oS1 > 0.3)
      wall(C, O, {
        ...common,
        beds: [[y0, y1]],
        s0: oS1,
        s1: b,
        mean: 1.5,
        header: 0,
        style: (o, y) => style(o, y, ci),
      });
    if (xa > ST.x0) {
      const xb = Math.max(ST.x0, xa - ((y1 - y0) / ST.rise) * ST.go),
        k = ST.rise / ST.go;
      const ta = stepTop(xa - 0.2) - 0.22,
        tb = Math.max(y0 + 0.06, ta - (xa - xb) * k);
      wallStone(
        C,
        'wall',
        O,
        sOf(xa, QZ),
        sOf(xb, QZ),
        y0,
        Math.min(y1, Math.max(ta, y0 + 0.1)),
        Math.min(y1, tb),
        offAt,
        {},
      );
    }
  });
  liftWall(C, O, lifts, { ...common, s0: oS0, s1: oP1, holes, breaks: [oJ] });
  liftWall(C, O, lifts, { ...common, s0: oP1, s1: oP0, holes, above: up, top: REF + COPE });
  liftWall(C, O, lifts, { ...common, s0: oP0, s1: O.L, holes });
  {
    const cuts = [...O.acc, ...holes.flatMap((h) => [h.s0, h.s1]), O.L, oP1, oP0].sort((a, b) => a - b);
    core(g, MAT.GRANITE);
    for (let i = 0; i < cuts.length - 1; i++) {
      const a = cuts[i],
        b = cuts[i + 1],
        m = (a + b) / 2;
      if (b - a < 0.002) continue;
      const f = O.f(m),
        N = [f.nx, 0, f.nz],
        P = (o, y) => O.p(o, offAt(o, y) - 0.1, y);
      const t = m > oS1 && m < oS0 ? ST.foot - 0.4 : REF + 0.1,
        strip = (ya, yb) => {
          if (yb > ya + 0.01) poly(g, [P(a, ya), P(b, ya), P(b, yb), P(a, yb)], N);
        };
      strip(BED, -3);
      let y = -3;
      for (const h of holes.filter((h) => m > h.s0 && m < h.s1).sort((p, q) => p.y0 - q.y0)) {
        strip(y, h.y0);
        y = h.y1;
      }
      strip(y, t);
      if (t > REF) poly(g, [P(a, t), P(b, t), O.p(b, -0.8, t + 0.2), O.p(a, -0.8, t + 0.2)], N);
    }
  }
  const copRun = (a, b, len, o_ = {}) => {
    let o = a;
    for (const w of bond(R, b - a, len, 0.35, 0.2)) {
      const p = o,
        q = (o += w);
      const cw = CW,
        Q = [xz(O.f(p, 0.08)), xz(O.f(q, 0.08)), xz(O.f(q, -cw)), xz(O.f(p, -cw))];
      const worn = o_.rough ? clamp(0.5 + 1.2 * n2(p * 0.17, 11)) : 0.3,
        ya = deckAt(...xz(O.f(p, -cw))),
        yb = deckAt(...xz(O.f(q, -cw))),
        sink = R() < 0.25 * worn ? -R.r(0.02, 0.06) : 0;
      const sides = 1 | (o_.endA && p === a ? 8 : 0) | (o_.endB && Math.abs(q - b) < 0.01 ? 2 : 0);
      block(C, 'cope', Q, REF, [ya - 0.012 + sink, yb - 0.012 + sink, yb + sink, ya + sink], sides, {
        dmg: 0.5 + 2 * worn * R(),
        tone: o_.rough ? age(p, 6.4) : 0.97,
      });
      attr(g, MAT.DRESSED, 0.4, 0.2, 0.4, 0.6);
      poly(
        g,
        Q.map(([x, z]) => [x, REF + 0.01, z]),
        [0, -1, 0],
      );
    }
  };
  copRun(0, oCorner, 1.5);
  copRun(oCorner, oS1, 1.5, { endB: true });
  copRun(oS0, oJ, 2.6, { endA: true });
  copRun(oJ, oP1, 1.5, { rough: 1, endB: true });
  copRun(oP0, O.L, 1.5, { rough: 1 });
  const oAtH = (t) => oTip + t * 8;
  thicken(
    C,
    O,
    offAt,
    [
      [sM(1, HW), sM(17, HW), 3.6, 0.7],
      [sM(16, HW), sM(27.5, HW), 2.0, 0.55],
      [oAtH(0.2), sM(38, HW), 2.6, 0.6],
      [sM(27, -HW), sM(39.5, -HW), 2.2, 0.5],
      [sM(17.5, -HW), sM(22.8, -HW), 3.3, 0.6],
    ].map(([p, q, ...r]) => [Math.min(p, q), Math.max(p, q), ...r]),
  );
  C.r2 = rng(77);
  parapet(C, O, oP1, oP0, (s) => sM(s, seaHW(s)));
  keying(C);
  molePaving(C);
  quayPaving(C);
  boatSteps(C, beds);
  for (const q of scuppers) {
    const [y0, y1] = scY,
      P = (ds, d, y) => O.p(q.o + ds, offAt(q.o, y) + d, y),
      f = O.f(q.o),
      hw = 0.3,
      H2 = (a, d) => {
        const p = P(a, d, y0);
        return [p[0], p[2]];
      };
    attr(g, MAT.GRANITE, 0.3, 0.1, 1, 0.15, [0.45, 0.45, 0.45]);
    poly(g, [P(-hw, -0.8, y0), P(hw, -0.8, y0), P(hw, -0.8, y1), P(-hw, -0.8, y1)], [f.nx, 0, f.nz]);
    attr(g, MAT.GRANITE, 0.6, 0.2, 0.8, 0.4, [0.7, 0.7, 0.7]);
    poly(g, [P(-hw, 0.02, y0), P(-hw, -0.8, y0), P(-hw, -0.8, y1), P(-hw, 0.02, y1)], [f.tx, 0, f.tz]);
    poly(g, [P(hw, 0.02, y0), P(hw, -0.8, y0), P(hw, -0.8, y1), P(hw, 0.02, y1)], [-f.tx, 0, -f.tz]);
    poly(g, [P(-hw, 0.02, y1), P(hw, 0.02, y1), P(hw, -0.8, y1), P(-hw, -0.8, y1)], [0, -1, 0]);
    const Q = [H2(-0.5, 0.4), H2(0.5, 0.4), H2(0.5, -0.8), H2(-0.5, -0.8)];
    block(C, 'cope', Q, y0 - 0.28, [y0 + 0.03, y0 + 0.03, y0 + 0.12, y0 + 0.12], 11, { tight: 4 });
    block(C, 'wall', [H2(-0.3, 0.2), H2(0.3, 0.2), H2(0.3, -0.4), H2(-0.3, -0.4)], y0 - 0.7, y0 - 0.26, 11, {
      tight: 4,
    });
    attr(g, MAT.DRESSED, 0.4, 0.3, 0.4, 0.6);
    poly(
      g,
      Q.map(([x, z]) => [x, y0 - 0.28, z]),
      [0, -1, 0],
    );
    C.W.emitter({ type: 'spout', pos: P(0, 0.5, y0 + 0.1), dir: norm([f.nx, -0.25, f.nz]), width: 0.55 });
    const gp = O.f(q.o, -(CW + 0.35));
    grate(C, gp.x, deckAt(gp.x, gp.z), gp.z, gp.tx, gp.tz);
    const sp = O.p(q.o, 0.5, y0);
    C.stains.push({ x: sp[0], z: sp[2], y: y0, r: 0.9, len: 5 });
  }
  for (const [x, z] of [
    [13.2, QZ - 0.75],
    [8.4, ST.zIn - 1.5],
    [3.2, ST.zIn - 1.5],
  ])
    bollard(C.iron, R, x, deckAt(x, z), z);
  const LX = 14.6;
  ladder(C.iron, R, (y) => [LX, QZ + qOff(Math.min(y, REF)) + 0.02], 0, 1, -1.5, deckAt(LX, QZ - CW));
  for (const [x, y] of [
    [2.6, 1.5],
    [4.8, 3.2],
    [7.2, 4.9],
  ])
    wallRing(C.iron, R, [x, y, ST.zIn + 0.02], 0, 1, 0.18, 0.02);
  for (const [x, y] of [
    [13.3, 4.9],
    [0.3, 4.9],
  ])
    wallRing(C.iron, R, [x, y, QZ + qOff(y) + 0.03], 0, 1, 0.18, QB);
  for (const s of [15, 29]) {
    const o = sM(s, -leeHW(s)),
      f = O.f(o, offAt(o, 4.8) + 0.03);
    wallRing(C.iron, R, [f.x, 4.8, f.z], f.nx, f.nz, 0.19, M.batter);
  }
  for (const [x, z, a] of [
    [5.5, 14.5, 0.4],
    [11, 15.5, 1.9],
    [2.5, 12.5, 2.6],
  ])
    deckRing(C.iron, R, x, deckAt(x, z), z, a);
  for (let o = oP1 + 3; o < oP0 - 1; o += 8) {
    const f = O.f(o);
    C.W.emitter({ type: 'overtop', pos: [f.x, C.crestAt(o), f.z], dir: [-f.nx, 0, -f.nz], width: 8 });
  }
}
const xz = (f) => [f.x, f.z];

function grate(C, x, y, z, tx, tz) {
  const g = C.iron,
    nx = -tz,
    nz = tx,
    P = (a, b, h) => [x + tx * a + nx * b, y + h, z + tz * a + nz * b];
  const bx = (a0, a1, b0, b1, h0, h1) =>
    hexa(g, [
      P(a0, b0, h0),
      P(a1, b0, h0),
      P(a1, b1, h0),
      P(a0, b1, h0),
      P(a0, b0, h1),
      P(a1, b0, h1),
      P(a1, b1, h1),
      P(a0, b1, h1),
    ]);
  attr(g, MAT.MORTAR, 0.2, 0, 1, 0.2, [0.4, 0.4, 0.4]);
  bx(-0.45, 0.45, -0.22, 0.22, -0.1, 0.015);
  iron(g, C.R, 0.6);
  for (let i = 0; i < 7; i++) {
    const a = -0.42 + i * 0.14;
    bx(a - 0.025, a + 0.025, -0.22, 0.22, -0.02, 0.035);
  }
  bx(-0.47, 0.47, -0.25, -0.2, -0.05, 0.035);
  bx(-0.47, 0.47, 0.2, 0.25, -0.05, 0.035);
}

const age = (o, y) => 0.95 + 0.22 * n2(o * 0.09 + 3.1, y * 0.12 + 1.7) + 0.08 * n2(o * 0.31, y * 0.5);

function parapet(C, O, a, b, oAt) {
  const R = C.r2,
    g = C.g,
    y0 = REF + COPE,
    CAP = 0.55,
    y2 = M.crest;
  const Q = (p, q, d0 = 0, d1 = PT) => [xz(O.f(p, d0 + 0.01)), xz(O.f(q, d0 + 0.01)), xz(O.f(q, -d1)), xz(O.f(p, -d1))];
  const V_ = ([x, z], y) => [x, y, z];
  const curved = (m) => {
    const f = O.f(m - 0.7),
      h = O.f(m + 0.7);
    return f.nx * h.nx + f.nz * h.nz < 0.997;
  };
  const sA = oAt(22),
    sB = oAt(14),
    tA = oAt(36),
    tB = oAt(28),
    rB = oAt(24),
    lB = oAt(41.5);
  const low = y2 - 0.35,
    worn = M.y + 0.5;
  const key = [
    a,
    a + 3.2,
    Math.max(a + 4.5, lB),
    Math.max(a + 4.5, lB) + 1.8,
    tA,
    tA + 2.6,
    tB - 1.6,
    tB,
    rB,
    b - 4.6,
    b,
  ];
  if (key[4] < key[3] + 1) key[4] = key[3] + 1;
  const K = [M.y + 0.4, low, low, y2, y2, worn, worn + 0.12, y2, y2, y2, M.y + 0.45];
  const sag = (o) => 0.32 * ss(sA, sA + 3.5, o) * (1 - ss(sB - 4, sB, o));
  const H = (o) => {
    let i = 1;
    while (i < key.length - 1 && o > key[i]) i++;
    return mix(K[i - 1], K[i], clamp((o - key[i - 1]) / (key[i] - key[i - 1]))) - sag(o);
  };
  const split = (p, q, mean, v = 0.45) => {
    const out = [];
    let s = p;
    while (s < q - 0.01) {
      let w = curved(s + 0.5) ? R.r(1.2, 1.9) : clamp(mean * Math.exp(R.g() * v), 1.1, 4.8);
      if (q - (s + w) < 1.0) w = q - s;
      out.push([s, s + w]);
      s += w;
    }
    return out;
  };
  const heartP = (p, q, ha, hb) => {
    core(g, MAT.GRANITE);
    const E_ = Q(p + (p === a ? 0.15 : 0), q - (q > b - 0.01 ? 0.15 : 0), -0.25, PT - 0.2);
    hexa(g, [
      ...E_.map((e) => V_(e, REF + 0.1)),
      V_(E_[0], ha - 0.12),
      V_(E_[1], hb - 0.12),
      V_(E_[2], hb - 0.12),
      V_(E_[3], ha - 0.12),
    ]);
  };
  for (let i = 0; i < key.length - 1; i++) {
    const p0 = key[i],
      p1 = key[i + 1],
      torn = i === 4 || i === 5,
      reb = i === 7,
      full = i === 3 || reb || i === 8;
    if (!full) {
      for (const [p, q] of split(p0, p1, torn ? 2.0 : 2.7)) {
        const ha = H(p),
          hb = H(q),
          sd = 5 | (p === a ? 8 : 0) | (q > b - 0.01 ? 2 : 0);
        block(
          C,
          torn ? 'rough' : 'cope',
          Q(p, q, 0.02, PT + 0.01),
          y0 - 0.35,
          [ha - 0.04, hb - 0.04, hb + 0.03, ha + 0.03],
          sd,
          { ch: 0.13, dmg: torn ? 1.8 : 1.0, tone: age((p + q) / 2, 7) * (torn ? 1.12 : 1) },
        );
        heartP(p, q, ha, hb);
      }
      continue;
    }
    for (const [p, q] of split(p0, p1, 2.1, 0.35)) {
      const m = (p + q) / 2,
        f = O.f(m),
        ya = H(p) - CAP,
        yb = H(q) - CAP,
        st = reb ? 'fix' : 'sea',
        dm = reb ? 1 : 0.7 + 1.2 * clamp(n2(m * 0.2, 5) + 0.3),
        tone = reb ? 1 : age(m, 7);
      wallStone(C, st, O, p, q, y0 - 0.01, ya, yb, () => 0.01, { dmg: dm, tone });
      stone(C, st, O.p(p, -PT, y0 - 0.3), O.p(q, -PT, y0 - 0.3), O.p(q, -PT, yb), O.p(p, -PT, ya), [-f.nx, 0, -f.nz], {
        dmg: dm,
        tone,
      });
      heartP(p, q, ya + 0.4, yb + 0.4);
    }
    for (const [u, v] of split(p0, p1, 3.2, 0.55)) {
      const m = (u + v) / 2,
        ca = H(u),
        cb = H(v);
      block(
        C,
        reb ? 'fix' : 'cope',
        Q(u, v, 0.04, PT + 0.02),
        [ca - CAP - 0.02, cb - CAP - 0.02, cb - CAP - 0.02, ca - CAP - 0.02],
        [ca - 0.04, cb - 0.04, cb + 0.03, ca + 0.03],
        5,
        {
          ch: reb ? 0.08 : R.r(0.11, 0.16),
          dmg: reb ? 0.5 : 0.6 + 1.4 * clamp(n2(m * 0.25, 1) + 0.4),
          tone: reb ? 1 : age(m, 7.5),
        },
      );
    }
  }
  C.crestAt = H;
}

function thicken(C, O, offAt, runs) {
  const R = rng(515),
    keep = C.R;
  C.R = R;
  for (const [o0, o1, top, d] of runs) {
    const cs = Math.min(d * 2.6, (o1 - o0) / 4),
      pts = [];
    const inner = (o) => xz(O.f(o, offAt(o, top) - 0.15)),
      outer = (o) => xz(O.f(o, offAt(o, top) + d));
    pts.push(inner(o0));
    pts.push(outer(o0 + cs));
    const n = Math.max(1, Math.ceil((o1 - o0 - 2 * cs) / 1.6));
    for (let i = 1; i <= n; i++) pts.push(outer(mix(o0 + cs, o1 - cs, i / n)));
    pts.push(inner(o1));
    const T = outline(pts, false),
      off = (s, y) => Math.max(0, top - y) * (M.batter + 0.04);
    const beds = makeBeds(R, top - 0.55, -7, 0.72, -2, 0.15),
      tone = R.r(0.82, 0.95);
    const breaks = [T.acc[1], T.acc[n + 1]];
    wall(C, T, {
      beds,
      top: top - 0.55,
      bot: -6.5,
      offAt: off,
      mean: 1.8,
      jump: 0.1,
      breaks,
      core: 0.2,
      coreMat: MAT.GRANITE,
      foot: BED,
      coreStep: 1.2,
      coreV: 30,
      style: (s, y) => (y < -2.4 ? 'deep' : { st: 'sea', tone, dmg: 1.2 }),
    });
    const spl = (s, y) => {
      const k = clamp((y - (top - 0.55)) / 0.55);
      return -k * (d - 0.12) * ss(0, T.acc[1], s) * (1 - ss(T.acc[n + 1], T.L, s));
    };
    const jy = top - 0.55;
    for (const [p, q] of [
      [0, T.acc[1]],
      [T.acc[1], T.acc[n + 1]],
      [T.acc[n + 1], T.L],
    ]) {
      let s = p;
      const curvedT = T.f(p + 0.1).nx * T.f(q - 0.1).nx + T.f(p + 0.1).nz * T.f(q - 0.1).nz < 0.95;
      for (const w of bond(R, q - p, curvedT ? 1.1 : 1.7, 0.35, 0)) {
        const m = s + w / 2,
          f = T.f(m),
          h = (u) => T.p(u, spl(u, top), top);
        stone(C, 'sea', T.p(s, 0, jy), T.p(s + w, 0, jy), h(s + w), h(s), [f.nx, 0.8, f.nz], {
          back: [-f.nx * 0.6, -0.8, -f.nz * 0.6],
          tone: tone * 1.12,
          dmg: 1.3,
        });
        s += w;
      }
    }
    core(C.g, MAT.GRANITE);
    for (let i = 0; i < T.pts.length - 1; i++) {
      const s = T.acc[i],
        t = T.acc[i + 1],
        f = T.f((s + t) / 2);
      poly(
        C.g,
        [
          T.p(s, -0.18, jy - 0.3),
          T.p(t, -0.18, jy - 0.3),
          T.p(t, spl(t, top) - 0.25, top - 0.15),
          T.p(s, spl(s, top) - 0.25, top - 0.15),
        ],
        [f.nx, 0.5, f.nz],
      );
    }
  }
  C.R = keep;
}

function molePaving(C) {
  const R = C.R,
    sEnd = MOLE_LEN - 1.5;
  let s = S_IN + 0.5;
  while (s < sEnd - 0.05) {
    let dv = clamp(0.95 * Math.exp(R.g() * 0.28), 0.55, 1.6);
    if (s < P0 && s + dv > P0 - 0.4) dv = P0 - s;
    if (sEnd - (s + dv) < 0.5) dv = sEnd - s;
    const inn = s < P0 - 0.01 ? CW - 0.05 : PT - 0.1;
    const a0 = -(leeHW(Math.max(s, jS)) - CW + 0.05),
      a1 = -(leeHW(Math.max(s + dv, jS)) - CW + 0.05),
      b0 = seaHW(s) - inn,
      b1 = seaHW(s + dv) - inn;
    let f = 0;
    for (const w of bond(R, b0 - a0, R.r(1.8, 2.8), 0.4, 0.08)) {
      const f0 = f,
        f1 = (f += w / (b0 - a0));
      const fix = s > 28 && s < 31.5 && f1 > 0.35 && f0 < 0.75;
      slab(
        C,
        [
          [s, mix(a0, b0, f0)],
          [s + dv, mix(a1, b1, f0)],
          [s + dv, mix(a1, b1, f1)],
          [s, mix(a0, b0, f1)],
        ],
        fix ? 'fix' : 'pave',
      );
    }
    s += dv;
  }
  const radius = (an) => {
    const ds = Math.cos(an),
      dt = Math.sin(an);
    let r = 9;
    for (; r > 1; r -= 0.03) {
      if (clear(sEnd + ds * r, dt * r)) break;
    }
    return r;
  };
  const clear = (s2, t2) => {
    const inn = t2 > -0.6 && s2 > sEnd + 1 ? PT - 0.1 : t2 > 0 ? PT - 0.1 : CW - 0.05,
      q = s2 - (END - CR),
      w = Math.abs(t2);
    if (q > 0 && w > HW2 - CR) return Math.hypot(q, w - (HW2 - CR)) < CR - inn;
    return w < flare(s2) - inn && s2 < END - inn;
  };
  const nR = 3,
    r0 = 1.0;
  for (let k = 0; k < nR; k++) {
    let acc = -Math.PI / 2;
    for (const w of bond(R, Math.PI, Math.PI / (4 + k * 3), 0.25, 0)) {
      const p = acc,
        q = (acc += w),
        P = (an, u) => {
          const r = mix(r0, radius(an), u);
          return [sEnd + Math.cos(an) * r, Math.sin(an) * r];
        };
      slab(C, [P(p, (k + 1) / nR), P(q, (k + 1) / nR), P(q, k / nR), P(p, k / nR)], 'pave');
    }
  }
  slab(
    C,
    [
      [sEnd, -0.98],
      [sEnd + 1.0, -0.75],
      [sEnd + 1.0, 0.75],
      [sEnd, 0.98],
    ],
    'pave',
  );
  attr(C.g, MAT.DRESSED, 0.4, 0.3, 0.4, 0.7, [0.85, 0.85, 0.85]);
  const lim = (s2) => {
    const q = s2 - (END - CR);
    return q <= 0 ? 99 : HW2 - CR + Math.sqrt(Math.max(0, (CR - 0.35) ** 2 - q * q));
  };
  for (let s2 = S_IN; s2 < END - 0.4; s2 += 1.5) {
    const s3 = Math.min(END - 0.4, s2 + 1.5);
    const P = (u, w) => {
      const e0 = -Math.min(leeHW(Math.max(u, jS)) - 0.35, lim(u)),
        e1 = Math.min(seaHW(u) - 0.35, lim(u)),
        t = mix(e0, e1, w);
      return W3(u, t, Math.min(deckM(u, t), M.y + 0.06) - 0.09);
    };
    for (let i = 0; i < 6; i++)
      poly(C.g, [P(s2, i / 6), P(s3, i / 6), P(s3, (i + 1) / 6), P(s2, (i + 1) / 6)], [0, 1, 0]);
  }
}
function slab(C, Q, st) {
  const P = Q.map(([s, t]) => {
    const [x, z] = moleWorld(s, t);
    return [x, deckAt(x, z), z];
  });
  const sm = (Q[0][0] + Q[2][0]) / 2,
    tm = (Q[0][1] + Q[2][1]) / 2;
  const dip = (M.y + 0.03 - 0.014 * (HW - PT - tm) - moleDeck(sm, tm)) * ss(4, 10, sm);
  stone(C, st, ...P, [0, 1, 0], {
    back: [0, -1, 0],
    cav: clamp(dip * 3, 0, 0.25),
    tone: 0.95 + 0.15 * n2(sm * 0.2, tm * 0.3 + 7) - (tm > 1.5 ? 0.08 : 0),
  });
}

function keying(C) {
  const R = rng(911),
    rock = C.rock,
    Q = L.quay.poly;
  C.lodStep = 0.45 * clamp(Math.sqrt(0.4 / LOD.k), 0.7, 1.5);
  C.dens = clamp(LOD.k / 0.4, 0.5, 1.3);
  const bat = (y) => Math.max(0, M.y - y) * M.batter;
  const footing = (out, a, b, crest, scale) => {
    if (!crest) return;
    for (let k = 0; k < 9; k++) {
      const y1 = 5.2 - k * 0.8,
        y0 = y1 - 0.8;
      let u = a;
      while (u < b && crest(u) > y1 - 0.9) u += 0.2;
      if (u >= b || u <= a || k % 4 === 3) continue;
      const w = R.r(1.4, 2.3),
        o2 = (0.35 + 0.07 * k + R.r(0, 0.25)) * scale,
        p0 = u - 0.8,
        p1 = Math.min(b + 1, u - 0.8 + w);
      const gr = rock(...out(u, o2, y0));
      if (gr > y1) continue;
      const Qb = [out(p0, o2, y0), out(p1, o2, y0), out(p1, -1.2, y0), out(p0, -1.2, y0)];
      block(C, 'rough', Qb, y0 - 0.6, y1, 11, { tight: 4, ch: 0.06, dmg: 1.5, lodK: 1.4 });
      core(C.g, MAT.GRANITE);
      const cx = Qb.reduce((s, q) => s + q[0] / 4, 0),
        cz = Qb.reduce((s, q) => s + q[1] / 4, 0),
        K = Qb.map(([x, z]) => [mix(x, cx, 0.12), mix(z, cz, 0.12)]);
      hexa(C.g, [...K.map(([x, z]) => [x, Math.max(-9, gr - 1), z]), ...K.map(([x, z]) => [x, y0 - 0.5, z])]);
    }
  };
  const root = (u, d, y) => moleWorld(S_IN + u, HW + bat(Math.max(y, -3)) + d);
  footing(root, 0, 13, wedge(C, R, root, 14, { width: 4, run: 7.5, count: 22, k: 1 }), 1);
  const QE = Q[2],
    QS = Q[3],
    lE = Math.hypot(QS[0] - QE[0], QS[1] - QE[1]),
    ex = (QS[0] - QE[0]) / lE,
    ez = (QS[1] - QE[1]) / lE;
  const east = (u, d, y) => {
    const k = qOff(clamp(y, -2, 6.5)) + d;
    return [QE[0] + ex * u + ez * k, QE[1] + ez * u - ex * k];
  };
  footing(east, 0, lE - 3.5, wedge(C, R, east, lE - 1.5, { width: 2.8, run: 5, count: 16, k: 6 }), 0.8);
  {
    const back = outline(
      [moleWorld(S_IN, HW), moleWorld(S_IN, -3), [Q[1][0], Q[1][1] - 0.5], [Q[2][0], Q[2][1]]],
      false,
    );
    const gb = (o) => {
      const q = back.f(o, 1.2);
      return rock(q.x, q.z);
    };
    wall(C, back, {
      beds: makeBeds(R, M.y - 0.15, -8, 0.7),
      top: M.y - 0.15,
      bot: (o) => gb(o) - 1,
      foot: -12,
      core: 0.15,
      coreMat: MAT.GRANITE,
      coreStep: 1,
      s1: 7.8,
      mean: 1.8,
      offAt: (o, y) => clamp(M.y - 0.15 - y, 0, 10) * 0.25 - 0.1,
      st: 'sea',
    });
    let o = -1;
    while (o < 13) {
      const w = R.r(1.8, 3.4),
        m = o + w / 2;
      o += w;
      const gr = gb(m),
        drop = deckAt(...xz(back.f(m, 0))) - gr;
      if (drop < 0.35) continue;
      const out = R.r(0.5, 1.4),
        y1 = M.y - R.r(0.25, 0.8),
        X_ = (u, d) => xz(back.f(u, d));
      block(C, 'rough', [X_(o - w, out), X_(o, out), X_(o, -1.5), X_(o - w, -1.5)], gr - 2, y1, 11, {
        tight: 4,
        ch: 0.1,
      });
    }
  }
  drift(C, R, (u, d) => moleWorld(4 - u, HW + d), 10, deckAt, { k: 2, reach: 1.0, out: 3 });
  const B = outline([[Q[0][0], Q[0][1] + 0.5], Q[0], Q[1], Q[2], [QE[0] + ex * 3, QE[1] + ez * 3]], false);
  drift(C, R, (u, d) => xz(B.f(u, d)), B.L, deckAt, { k: 9, reach: 1.0, out: 3.5 });
}
const QEXT = 0.7;

function quayPaving(C) {
  const R = C.R,
    g = C.g,
    [q0, q1, q2, q3] = L.quay.poly;
  const xOn = (A, B, z) => mix(A[0], B[0], (z - A[1]) / (B[1] - A[1]));
  const moleW = (z) => {
    for (let x = -8; x < 8; x += 0.04) {
      const [s, t] = moleLocal(x, z);
      if (s < S_IN + 0.45) break;
      if (t < -(leeHW(Math.max(s, jS)) - CW - 0.03)) return x;
    }
    return null;
  };
  const isBack = (z) => moleW(z) === null,
    bx = (z) =>
      z <= q0[1] - 0.6
        ? xOn(q0, q1, Math.max(z, q1[1]))
        : Math.max(xOn(q0, q1, z), -4 - (12 - z) * 0.75 + (z - 11.4) * 3);
  const reach = (x, z, sg) => {
    let e = QEXT;
    while (e < 1.8 && C.rock(x + sg * e, z) < deckAt(x + sg * e, z) + 0.1) e += 0.3;
    return e;
  };
  const west = (z) => moleW(z) ?? bx(z) - reach(bx(z), z, -1);
  const east = (z) => (z > q2[1] ? xOn(q2, q3, z) - 0.6 : xOn(q2, q1, z) + reach(xOn(q2, q1, z), z, 1) * 1.1);
  const V = (x, z, d = 0) => [x, deckAt(x, z) - d, z];
  const lay = (l0, r0, l1, r1, z0, z1) => {
    const w = Math.max(r0 - l0, r1 - l1);
    if (w < 0.2) return;
    let f = 0;
    for (const k of bond(R, w, R.r(1.6, 2.6), 0.4, 0.08)) {
      const a = f,
        b = (f += k / w),
        xm = mix(l0, r0, (a + b) / 2);
      stone(
        C,
        z0 > 12.5 && z1 < 16 && xm > 8 && xm < 12 ? 'fix' : 'pave',
        V(mix(l1, r1, a), z1),
        V(mix(l1, r1, b), z1),
        V(mix(l0, r0, b), z0),
        V(mix(l0, r0, a), z0),
        [0, 1, 0],
        { back: [0, -1, 0] },
      );
    }
  };
  const zTop = 7.3,
    zBack = ST.zIn - 0.85;
  const rows = [zTop];
  while (rows[rows.length - 1] < zBack - 1.4)
    rows.push(rows[rows.length - 1] + clamp(0.95 * Math.exp(R.g() * 0.25), 0.6, 1.4));
  rows.push(zBack, ST.zIn + 0.1);
  for (let i = 0; i < rows.length - 1; i++) {
    const z0 = rows[i],
      z1 = rows[i + 1],
      kw = R.r(-0.5, 0.5),
      ke = R.r(-0.5, 0.5),
      W_ = (z) => west(z) - (isBack(z) ? kw : 0),
      E_ = (z) => east(z) + (z <= q2[1] ? ke : 0);
    lay(W_(z0), E_(z0), W_(z1), E_(z1), z0, z1);
  }
  for (const side of [0, 1]) {
    const z0 = ST.zIn + 0.1,
      z1 = QZ - CW + 0.3;
    if (side) lay(ST.x1 + 0.1, east(z0) + 0.3, ST.x1 + 0.1, east(z1) + 0.3, z0, z1);
    else lay(west(z0), ST.x0 - 0.1, west(z1), ST.x0 - 0.1, z0, z1);
  }
  attr(g, MAT.DRESSED, 0.4, 0.3, 0.4, 0.7, [0.85, 0.85, 0.85]);
  const Z = [...rows, QZ - 0.3];
  for (let i = 0; i < Z.length - 1; i++) {
    const z0 = Z[i],
      z1 = Z[i + 1],
      cl = (x, z) => Math.min(x, xOn(q2, q3, Math.max(z, q2[1])) - 0.3);
    const wa = west(z0) + (isBack(z0) ? 0.55 : 0),
      wb = west(z1) + (isBack(z1) ? 0.55 : 0);
    const sp =
      z1 > ST.zIn + 0.2
        ? [
            [west(z0), ST.x0 - 0.1, west(z1), ST.x0 - 0.1],
            [ST.x1 + 0.1, cl(99, z0), ST.x1 + 0.1, cl(99, z1)],
          ]
        : [[wa, cl(east(z0), z0), wb, cl(east(z1), z1)]];
    for (const [a, b, c, d] of sp) {
      const n = Math.max(1, Math.ceil((b - a) / 2));
      for (let k = 0; k < n; k++)
        poly(
          g,
          [
            V(mix(a, b, k / n), z0, 0.08),
            V(mix(a, b, (k + 1) / n), z0, 0.08),
            V(mix(c, d, (k + 1) / n), z1, 0.08),
            V(mix(c, d, k / n), z1, 0.08),
          ],
          [0, 1, 0],
        );
    }
  }
}

function boatSteps(C, beds) {
  const R = C.R,
    g = C.g;
  for (let i = 0; i < ST.n; i++) {
    const xa = ST.x1 - i * ST.go,
      last = i === ST.n - 1,
      xb = last ? ST.x0 - 0.1 : xa - ST.go,
      y = ST.yTop - ST.rise * (i + 1),
      zo = QZ + qOff(y - 0.3) + 0.04;
    block(
      C,
      'tread',
      [
        [xb, zo],
        [xb, ST.zIn - 0.1],
        [xa + 0.04, ST.zIn - 0.1],
        [xa + 0.04, zo],
      ],
      y - 0.32,
      y,
      last ? 8 : 9,
      { tight: last ? 7 : 6, lodK: 1.8, dmg: 0.8 },
    );
  }
  const B = outline(
      [
        [ST.x1 + 0.3, ST.zIn],
        [ST.x0 - 0.3, ST.zIn],
      ],
      false,
    ),
    rake = (o) => stepTop(ST.x1 + 0.3 - o + 0.3) - 0.4;
  wall(C, B, { beds, top: REF + 0.1, bot: rake, foot: (o) => rake(o) - 0.6, st: 'wall', mean: 1.5, coreStep: 1.2 });
  let x = ST.x1 + 0.05;
  for (const w of bond(R, ST.x1 - ST.x0 + 0.1, 1.7, 0.3, 0)) {
    block(
      C,
      'cope',
      [
        [x, ST.zIn + 0.04],
        [x - w, ST.zIn + 0.04],
        [x - w, ST.zIn - 0.9],
        [x, ST.zIn - 0.9],
      ],
      REF,
      deckAt(x - w / 2, ST.zIn - 0.85) + 0.03,
      1,
      { ch: 0.05 },
    );
    x -= w;
  }
  const E = outline(
    [
      [ST.x0, QZ + 1.4],
      [ST.x0, ST.zIn - 0.2],
    ],
    false,
  );
  [[REF, deckAt(ST.x0, QZ - CW)], ...beds].forEach(([y0, y1], ci) => {
    if (y1 < ST.foot - 0.5) return;
    const zo = ci ? QZ + qOff(y1) : QZ + 0.08,
      a = QZ + 1.4 - zo;
    let o = a;
    for (const w of ci ? bond(R, E.L - a, 1.2, 0.3, 0) : [zo - (QZ - CW)]) {
      wallStone(C, ci ? 'wall' : 'cope', E, o, o + w, y0, y1, y1, () => 0, {});
      o += w;
    }
  });
  core(g, MAT.GRANITE);
  const X = ST.x0 - 0.09;
  poly(
    g,
    [
      [X, ST.foot - 1, ST.zIn - 0.2],
      [X, ST.foot - 1, QZ + qOff(ST.foot - 1) - 0.08],
      [X, REF, QZ - 0.05],
      [X, REF, ST.zIn - 0.2],
    ],
    [1, 0, 0],
  );
  poly(
    g,
    [
      [X, REF, QZ - CW],
      [X, REF, QZ],
      [X, 6.2, QZ],
      [X, 6.2, QZ - CW],
    ],
    [1, 0, 0],
  );
  for (let i = 0; i < ST.n; i += 3) {
    const xa = ST.x1 - i * ST.go + (i ? 0 : 0.15),
      xb = i + 3 >= ST.n ? ST.x0 - 0.15 : xa - 3 * ST.go,
      ya = stepTop(xa - 0.2) - 0.3,
      yb = Math.min(ya, stepTop(xb + 0.05) - 0.3);
    const lo = ST.foot - 1.5,
      zo = (y) => QZ + qOff(y) - 0.08,
      zi = ST.zIn - 0.2;
    hexa(g, [
      [xa, lo, zi],
      [xa, lo, zo(lo)],
      [xb, lo, zo(lo)],
      [xb, lo, zi],
      [xa, ya, zi],
      [xa, ya, zo(ya)],
      [xb, yb, zo(yb)],
      [xb, yb, zi],
    ]);
  }
  poly(
    g,
    [
      [ST.x1 + 0.1, 4, ST.zIn - 0.2],
      [ST.x1 + 0.1, 4, QZ],
      [ST.x1 + 0.1, 6.3, QZ],
      [ST.x1 + 0.1, 6.3, ST.zIn - 0.2],
    ],
    [-1, 0, 0],
  );
}

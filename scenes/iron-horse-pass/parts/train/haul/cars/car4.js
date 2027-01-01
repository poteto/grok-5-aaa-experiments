//
//
//
import { woodUnderframe, airBrake, trainLine, endGear, brakeStaff } from '../../model/cars/underframe.js';
import { runningGear } from '../../model/cars/trucks.js';
import { CB } from '../../model/carKit.js';
import { M, grab, stirrup, endFrame } from '../../model/cars/kit.js';
import {
  gain,
  line,
  tag,
  ties,
  blocks,
  piece,
  K,
  MOVE,
  C,
  S,
  L,
  B,
  at,
  rot,
  begin,
  end,
  legacy,
  rod,
  torus,
  rivet,
  rivets,
  bolt,
  nutSq,
  chain,
  tail,
  strap,
  timber,
  chock,
  decal,
  sideDecal,
  endDecal,
  moving,
  PI,
  TAU,
  add,
  sub,
  mul,
  madd,
  norm,
  cross,
  lerp,
  lerp3,
  shade,
  mixc,
  rng,
  xfT,
  xfRZ,
  xfRX,
  xfRY,
  xfMul,
  xfAlongX,
  hull2,
  extrudeX,
  hash,
  cylX,
  cylY,
  cylZ,
  sat,
} from './loads-kit.js';
import { tangentChock, strapZ } from './loads-block.js';
import { makeLog, buildLog, FIR, CEDAR, PINE, SPRUCE, LARCH, SNAG, bands, fitRuns } from './loads-log.js';

const X0 = -0.36,
  X1 = -12.64,
  TOPF = 1.2,
  HW = 1.36;
const BUNKS = [-2.3, -6.5, -10.7],
  BT = 1.5; //

function frame(g, R, D) {
  const lod = g.lod,
    dark = [0.3, 0.25, 0.21],
    paint = [0.3, 0.17, 0.12];
  //
  for (const s of [-1, 1]) {
    S(g, K.PWOOD, paint, 0.7);
    B(g, X1, TOPF - 0.34, s * HW - 0.09, X0, TOPF + 0.02, s * HW + 0.09, 0.015, { grain: 0, sub: lod ? 0 : 1.5 });
    S(g, K.WOOD, dark, 0.7);
    B(g, X1 + 0.2, TOPF - 0.3, s * 0.24 - 0.13, X0 - 0.2, TOPF + 0.04, s * 0.24 + 0.13, 0.015, { grain: 0 });
  }
  //
  for (const [x, d] of [
    [X0, 1],
    [X1, -1],
  ]) {
    S(g, K.PWOOD, shade(paint, 0.9), 0.7);
    B(g, x - d * 0.26, TOPF - 0.36, -HW - 0.1, x + d * 0.005, TOPF + 0.03, HW + 0.1, 0.015, { grain: 2 });
  }
  //
  const xs = [-1.2, -3.4, -4.45, -5.5, -7.5, -8.55, -9.6, -11.8];
  for (const x of xs) {
    S(g, K.WOOD, shade(dark, 0.9 + R() * 0.3), 0.7);
    B(g, x - 0.08, TOPF - 0.24, -HW + 0.08, x + 0.08, TOPF, HW - 0.08, 0.012, { grain: 2 });
  }
  if (lod < 2)
    for (const [a, b] of [
      [-3.4, -4.45],
      [-4.45, -5.5],
      [-7.5, -8.55],
      [-8.55, -9.6],
    ])
      for (const s of [-1, 1]) {
        S(g, K.IRON, C.iron, 0.6);
        const f = Math.round(a) & 1 ? 1 : -1;
        rod(
          g,
          [a, TOPF - 0.1, s * (f > 0 ? 0.37 : HW - 0.09)],
          [b, TOPF - 0.1, s * (f > 0 ? HW - 0.09 : 0.37)],
          lod ? 0.025 : 0.018,
          5,
          false,
        );
      }
  //
  const plank = (xa, xb, za, zb) => {
    if (lod) {
      S(g, K.WOOD, [0.45, 0.4, 0.34], 0.8);
      B(g, xa, TOPF + 0.02, za, xb, TOPF + 0.08, zb, 0, { grain: 2 });
      return;
    }
    const n = Math.round((xb - xa) / 0.22);
    for (let i = 0; i < n; i++) {
      const x = lerp(xa, xb, i / n),
        w = (xb - xa) / n;
      S(g, K.WOOD, shade(mixc([0.5, 0.42, 0.33], [0.5, 0.48, 0.45], R()), 0.8 + R() * 0.3), 0.8);
      B(
        g,
        x + 0.008,
        TOPF + 0.02,
        za + R() * 0.03,
        x + w - 0.008,
        TOPF + 0.08 + (R() - 0.5) * 0.008,
        zb - R() * 0.03,
        0.008,
        { grain: 2, skip: '-y', uvOff: R() * 9 },
      );
    }
  };
  plank(-3.0, -0.62, -HW + 0.1, HW - 0.1);
  plank(-12.38, -10.0, -HW + 0.1, HW - 0.1);
  for (const z of [-0.75, 0.75]) {
    S(g, K.WOOD, [0.44, 0.39, 0.33], 0.8);
    B(g, -10.0, TOPF, z - 0.14, -3.0, TOPF + 0.06, z + 0.14, 0.008, { grain: 0 });
  }
  //
  if (lod < 2)
    for (const s of [-1, 1]) {
      const z = s * (HW + 0.09);
      S(g, K.IRON, C.iron, 0.6);
      for (const x of xs) {
        B(g, x - 0.07, TOPF - 0.3, z, x + 0.07, TOPF - 0.02, z + s * 0.012, 0);
        for (const y of [-0.24, -0.08]) nutSq(g, [x, TOPF + y, z + s * 0.012], [0, 0, s], 0.022);
      }
      for (const [x, d] of [
        [X0, -1],
        [X1, 1],
      ])
        B(g, x, TOPF - 0.3, z, x + d * 0.5, TOPF - 0.04, z + s * 0.012, 0);
      //
      for (const x of [-4.4, -6.0, -7.0, -8.65]) {
        B(g, x - 0.08, TOPF - 0.26, z, x + 0.08, TOPF - 0.06, z + s * 0.05, 0.008);
        torus(g, [x, TOPF - 0.16, z + s * 0.07], [1, 0, 0], 0.05, 0.015, 10, 4);
      }
    }
  for (const s of [-1, 1]) {
    sideDecal(D, s, s > 0 ? -8.02 : -4.98, TOPF - 0.16, 0.86, 0.11, HW + 0.09, 'laNum4', [0.78, 0.75, 0.68]);
    sideDecal(D, s, s > 0 ? -4.98 : -8.02, TOPF - 0.16, 0.7, 0.175, HW + 0.09, 'flatData', [0.78, 0.75, 0.68]);
  }
}

const SZ = 1.49; //

/*                                                                             */
function logChock(G, x0, x1, s, out, top, ang = 0.95) {
  const c = G.at((x0 + x1) / 2),
    nu = Math.cos(ang),
    nv = -Math.sin(ang);
  let d = 0;
  for (let i = 0; i <= 4; i++) {
    const t = G.tOf(lerp(x0, x1, i / 4)),
      q = G.ctr(t);
    for (let k = 0; k <= 12; k++) {
      const an = PI - s * lerp(0, 1.5, k / 12),
        r = G.base(t, an) + 0.005,
        u = s * (q[2] + Math.sin(an) * r - c.z),
        v = q[1] + Math.cos(an) * r - c.y;
      d = Math.max(d, u * nu + v * nv);
    }
  }
  return tangentChock(c.z, c.y, d, s, BT + 0.015, out - s * c.z, top, ang, 0.08);
}

/*                                                         */
function bunk(g, R, x, logs, hS) {
  const lod = g.lod,
    w = 0.27,
    col = [0.5, 0.4, 0.3];
  timber(g, R, x - w, TOPF + 0.02, -1.56, x + w, BT, 1.56, col, { b: 0.025, wear: 0.7 });
  S(g, K.IRON, [0.24, 0.22, 0.21], 0.6);
  B(g, x - w - 0.01, BT - 0.005, -1.56, x + w + 0.01, BT + 0.015, 1.56, 0.004);
  //
  for (const s of [-1, 1]) B(g, x - w - 0.02, TOPF - 0.2, s * 1.3, x + w + 0.02, BT + 0.03, s * 1.575, 0.012);
  if (lod < 2) {
    for (const z of [-0.24, 0.24, -0.8, 0.8])
      B(g, x - w - 0.012, TOPF - 0.1, z - 0.04, x + w + 0.012, BT, z + 0.04, 0, { skip: '+y-y' });
    for (const s of [-1, 1]) {
      for (const k of [-1, 1]) {
        g.beam([x + k * (w + 0.4), TOPF + 0.03, s * HW], [x + k * w, BT - 0.06, s * HW], 0.1, 0.04, 0.005, {
          up: [0, 1, 0],
        });
        for (const y of [TOPF + 0.05, BT - 0.08]) nutSq(g, [x + k * (w + 0.02), y, s * 1.43], [k, 0, 0], 0.03);
      }
      for (const dx of [-0.12, 0.12]) nutSq(g, [x + dx, (TOPF + BT) / 2, s * 1.575], [0, 0, s], 0.025);
    }
  }
  const tops = [];
  for (const s of [-1, 1]) {
    //
    const top = hS + (R() - 0.5) * 0.25,
      lean = (R() - 0.5) * 0.1,
      a = [x, TOPF - 0.1, s * SZ],
      b = [x + lean, top, s * (SZ + 0.02)];
    S(g, K.WOOD, shade(mixc([0.62, 0.48, 0.33], [0.5, 0.45, 0.4], R() * 0.6), 0.9 + R() * 0.2), 0.55);
    piece(
      g,
      () =>
        g.sweep(
          [a, lerp3(a, b, 0.5), b],
          lod === 2
            ? [
                [-0.1, -0.065],
                [0.1, -0.065],
                [0.1, 0.065],
                [-0.1, 0.065],
              ]
            : [
                [-0.075, -0.065],
                [0.075, -0.065],
                [0.1, -0.04],
                [0.1, 0.04],
                [0.075, 0.065],
                [-0.075, 0.065],
                [-0.1, 0.04],
                [-0.1, -0.04],
              ],
          { closedSec: true, up: [0, 0, 1], scale: (t) => [1 - t * 0.3, 1 - t * 0.25] },
        ),
      a,
    );
    S(g, K.IRON, [0.24, 0.22, 0.21], 0.6);
    B(g, x - 0.125, BT, s * (SZ - 0.085), x + 0.125, BT + 0.4, s * (SZ + 0.08), 0.01);
    if (lod < 2) {
      for (const f of [0.5, 0.82]) {
        const p = lerp3(a, b, f),
          k = 1 - f * 0.3;
        B(g, p[0] - 0.1 * k - 0.01, p[1] - 0.035, p[2] - 0.07, p[0] + 0.1 * k + 0.01, p[1] + 0.035, p[2] + 0.07, 0.005);
      }
      for (const y of [0.12, 0.3]) nutSq(g, [x + 0.125, BT + y, s * SZ], [1, 0, 0], 0.028);
    }
    tops.push(b);
    //
    const G = logs[s > 0 ? logs.length - 1 : 0];
    S(g, K.WOOD, shade(col, 0.95 + R() * 0.2), 0.6);
    piece(g, () => B(g, x - 0.62, BT - 0.16, s * 1.12, x + 0.62, BT + 0.015, s * 1.4, lod ? 0 : 0.012, { grain: 0 }), [
      x,
      BT - 0.16,
      s,
    ]);
    for (const k of [-1, 1]) {
      const xa = x + k * 0.13,
        xb = x + k * 0.6,
        poly = logChock(G, xa, xb, s, 1.4, BT + 0.42, 0.8);
      S(g, K.WOOD, shade([0.7, 0.56, 0.4], 0.9 + R() * 0.2), 0.55);
      piece(g, () => extrudeX(g, poly, Math.min(xa, xb), Math.max(xa, xb), lod ? 0 : 0.012), [xa, BT, s]);
      strapZ(g, x + k * 0.42, BT - 0.14, poly[2][1] - 0.02, s * 1.4, s, 0.1);
    }
  }
  return tops;
}

/*                                                       */
function binder(g, a, b, out, col = [0.8, 0.52, 0.08]) {
  const t = norm(sub(b, a)),
    c = lerp3(a, b, 0.5),
    side = norm(cross(t, out)),
    k = L(g, 1, 1.25, 1.6);
  S(g, K.PAINT, col, 0.8);
  g.beam(madd(c, t, -0.2), madd(c, t, 0.2), 0.14 * k, 0.1 * k, 0.012, { up: out });
  const h0 = madd(madd(c, t, -0.12), out, 0.05),
    h1 = madd(madd(madd(c, t, 0.7), out, 0.07), side, 0.12);
  rod(g, h0, h1, 0.032 * k, 8);
  line(g, 'binder handle', [h0, h1], { trim: 0 });
  if (g.lod === 2) return c;
  S(g, K.IRON, [0.2, 0.19, 0.18], 0.5);
  for (const q of [-1, 1]) rod(g, madd(c, t, q * 0.16), madd(madd(c, t, q * 0.4), side, q * 0.06), 0.03, 6);
  rod(g, madd(h0, side, -0.09), madd(h0, side, 0.09), 0.045, 8);
  return c;
}

const CH = 0.19,
  chainS = (g) => S(g, K.IRON, [0.2, 0.19, 0.185], 0.35);
/*                                                                 */
function wrapper(g, logs, x, o = {}) {
  const circ = logs
    .filter((G) => x < Math.max(G.o.xa, G.o.xb) && x > Math.min(G.o.xa, G.o.xb))
    .map((G) => {
      const c = G.at(x);
      return [c.z, c.y, c.r + 0.06];
    });
  const A = o.anchor;
  const H = hull2(A ? [...circ, [-A[0], A[1], 0.02], [A[0], A[1], 0.02]] : circ, L(g, 24, 16, 12));
  let P = H.map((p) => [x + (o.skew || 0) * p[0], p[1], Math.max(-1.49, Math.min(1.49, p[0]))]);
  if (A) {
    let start = -1;
    P.forEach((p, i) => {
      if (p[1] < A[1] + 0.05 && (start < 0 || p[2] > P[start][2])) start = i;
    });
    const seq = [];
    for (let k = 0; k < P.length; k++) {
      const p = P[(start + k) % P.length];
      seq.push(p);
      if (k > 2 && p[1] < A[1] + 0.05) break;
    }
    P = seq;
  } else P.push(P[0]);
  if (o.dry) return P;
  chainS(g);
  ties('wrapper@' + x, () => chain(g, P, CH, { up: [1, 0, 0], k: 6 }), { trim: A ? 0.15 : 0, floor: 0 });
  return P;
}
/*                                                                              */
function onPath(P, y, s) {
  for (let i = 1; i < P.length; i++) {
    const a = P[i - 1],
      b = P[i];
    if ((a[2] + b[2]) * s > 0 && (a[1] - y) * (b[1] - y) <= 0 && a[1] !== b[1]) {
      const u = (y - a[1]) / (b[1] - a[1]);
      return { p: lerp3(a, b, u), t: norm(a[1] < b[1] ? sub(b, a) : sub(a, b)) };
    }
  }
  return null;
}

export const car = {
  kind: 'logs',
  height: 4.2,
  params: [0.81, 0.0, 0.15, 0.4, 0, 1, 0],
  build(g, lod, D, spec) {
    g.setBone(CB.body);
    legacy(g);
    const tF = -spec.truckF,
      tR = -spec.truckR;
    woodUnderframe(g, X0 - 0.01, X1 + 0.01, {
      hw: HW - 0.04,
      top: TOPF - 0.04,
      depth: 0.26,
      truck: [tF, tR],
      kind: 'archbar',
      wheelR: spec.wheelR,
      sills: [0.62],
      needles: [-4.9, -8.1],
      queen: 0.3,
      truss: [0.62, 1.15],
      seed: 44,
      color: [0.25, 0.17, 0.13],
      floor: false,
    });
    airBrake(g, -6.8, TOPF - 0.3, { z: 0.4, span: 3.2, hw: HW });
    trainLine(g, X0, X1, TOPF - 0.36, -0.4);
    brakeStaff(g, X1 + 0.1, TOPF - 0.4, TOPF + 0.95, -1.2, { ratchetY: TOPF + 0.1, r: 0.18 });
    for (const [x, dir] of [
      [X0, 1],
      [X1, -1],
    ]) {
      g.push(endFrame(dir, x));
      M.iron(g, 1, [0.85, 0.8, 0.75]);
      for (const s of [-1, 1]) stirrup(g, s * 1.05, TOPF - 0.36, 0.45, 0.4, 0.05);
      for (const s of [-1, 1]) grab(g, s * 0.75 - 0.2, TOPF - 0.2, s * 0.75 + 0.2, TOPF - 0.2, 0.07);
      g.pop();
    }
    endGear(g, spec, X0, X1, { hw: HW, leverY: TOPF - 0.12 });
    runningGear(g, spec, 'archbar', { wheel: {} });
    begin(g, 41, [{ seg: 0.8, bev: 0.014 }, { seg: 0.45, bev: 0.02 }, null][lod]);
    const gv = g.nv;
    const R = rng(404);
    frame(g, R, D);
    //
    const white = [0.3, 0.26, 0.24],
      yel = [0.62, 0.54, 0.4],
      blu = [0.36, 0.39, 0.43],
      rd = [0.48, 0.3, 0.25];
    const IN = 1.4;
    //
    const logs = [];
    const rest = (x, z, r) => {
      let y = BT + r - 0.015;
      for (const G of logs) {
        const c = G.at(x),
          d = c.r + r - 0.035,
          dz = z - c.z;
        if (Math.abs(dz) < d) y = Math.max(y, c.y + Math.sqrt(d * d - dz * dz));
      }
      return y;
    };
    const valley = (x, A, Bq, r) => {
      const p = A.at(x),
        q = Bq.at(x),
        [l, h] = p.z < q.z ? [p, q] : [q, p];
      const dz = h.z - l.z,
        dy = h.y - l.y,
        d = Math.hypot(dz, dy),
        ra = l.r + r - 0.035,
        rb = h.r + r - 0.035,
        al = (ra * ra - rb * rb + d * d) / (2 * d),
        hh = Math.sqrt(Math.max(0, ra * ra - al * al));
      return [l.y + (dy / d) * al + (dz / d) * hh, l.z + (dz / d) * al - (dy / d) * hh];
    };
    const put = (o, place) => {
      const c0 = place(o.xa, o.r0),
        c1 = place(o.xb, o.r1);
      const G = makeLog({ bend: [0.02, 0.02], flare: 0.6, lift: o.scars ? 1.2 : 0, ...o, c0, c1 });
      logs.push(G);
      return G;
    };
    const Q = rng(91);
    const knots = (side, n, stub = 0.12) =>
      Array.from({ length: n }, (_, i) => ({
        t: 0.45 + (0.5 * (i + Q())) / n,
        a: side + (Q() - 0.5) * 1.3,
        s: 0.06 + Q() * 0.03,
        h: 0.04 + Q() * 0.02,
        stub: Q() < 0.6 ? stub * (0.5 + Q()) : 0,
        broken: Q() < 0.4 ? 1 : 0,
      }));
    const occ =
      (s, up = 0) =>
      (t, a) => {
        const inward = -s * Math.sin(a),
          down = -Math.cos(a);
        return 1 - 0.3 * sat(inward * 1.2) - 0.08 * sat(down) - up * 0.05 * sat(-down);
      };
    const buried = (s, a0, a1) => (a) => {
      const q = -s * Math.atan2(Math.sin(a), Math.cos(a));
      return q > a0 && q < a1;
    }; //
    //
    const b0 = put(
      {
        seat: BT,
        seed: 23,
        dark: 0.95,
        tone: [1.0, 0.95, 0.9],
        btone: [1.05, 0.97, 0.93],
        mud: [
          [0.2, 3.2, -1.9, 1.0, 0.75],
          [6.5, 8.5, -1.6, 0.8, 0.6],
        ],
        endMud: 0.45,
        endK: 0.98,
        sp: CEDAR,
        xa: -12.1,
        xb: -0.8,
        r0: 0.52,
        r1: 0.45,
        notch: { a: -2.2, off: 0.5, step: 0.1 },
        occ: occ(-1, 1),
        hide: buried(-1, 0.9, 3.2),
        scars: bands(5, 11.3, 0.48, -2.3, -0.7, 0.5),
        knots: knots(-1.7, 3, 0.06),
        marks: [
          ['laLog5', rd, 0.55],
          ['laLog3', white, 0.5],
        ],
      },
      (x, r) => [BT + r - 0.015, -IN + r],
    );
    const b1 = put(
      {
        seat: BT,
        seed: 51,
        dark: 0.95,
        tone: [1.0, 0.95, 0.9],
        endMud: 0.35,
        endK: 1.0,
        sp: SPRUCE,
        xa: -0.95,
        xb: -12.25,
        r0: 0.45,
        r1: 0.4,
        notch: { a: 2.8, off: 0.5, step: 0.08 },
        occ: () => 0.8,
        peel: 1,
        nA: [20, 12, 8],
        nL: [12, 6, 2],
        marks: [['laLog3', blu, 0.5], null],
      },
      (x, r) => {
        const c = b0.at(x);
        return [BT + r - 0.015, c.z + c.r + r - 0.02];
      },
    );
    const b2 = put(
      {
        seat: BT,
        seed: 11,
        dark: 0.93,
        tone: [1.0, 0.94, 0.88],
        mud: [
          [0.0, 2.8, 2.0, 1.0, 0.8],
          [7.0, 9.0, 1.8, 0.8, 0.65],
        ],
        endMud: 0.45,
        endK: 0.98,
        sp: { ...FIR, bark: [0.4, 0.33, 0.28], bark2: [0.47, 0.42, 0.38], furrow: [0.27, 0.19, 0.14] },
        xa: -0.65,
        xb: -12.15,
        r0: 0.54,
        r1: 0.47,
        notch: { a: 2.3, off: 0.5, step: 0.1 },
        occ: occ(1, 1),
        hide: buried(1, 0.9, 3.2),
        scars: bands(8, 11.5, 0.5, 0.8, 2.1, 0.12, 1),
        lift: 0,
        knots: knots(1.8, 3, 0.06),
        marks: [
          ['laLog1', white, 0.56],
          ['laLog2', yel, 0.5],
        ],
      },
      (x, r) => [BT + r - 0.015, IN - r],
    );
    //
    const m0 = put(
      {
        seed: 64,
        grey: 0.75,
        bgrey: 0.6,
        btone: [1.25, 1.25, 1.25],
        tone: [1.0, 1.08, 1.25],
        mud: [[5.0, 7.5, -1.7, 0.8, 0.6]],
        age: 0.35,
        endK: 1.06,
        sp: LARCH,
        xa: -1.0,
        xb: -11.9,
        r0: 0.49,
        r1: 0.43,
        notch: { a: -1.0, off: 0.5, step: 0.09 },
        occ: occ(-1, 0.5),
        hide: buried(-1, 0.9, 3.2),
        scars: bands(13, 10.9, 0.46, -2.1, -0.2, 0.5),
        knots: knots(-1.2, 4),
        marks: [
          ['laLog4', blu, 0.52],
          ['laLog6', white, 0.48],
        ],
      },
      (x, r) => {
        const z = -IN + r + 0.22;
        return [rest(x, z, r), z];
      },
    );
    const m1 = put(
      {
        seed: 37,
        tone: [1.05, 0.96, 0.87],
        btone: [1.12, 1.06, 1.0],
        endK: 1.03,
        mud: [
          [0.3, 3.0, 1.7, 0.9, 0.7],
          [7.6, 9.2, 1.2, 0.6, 0.5],
        ],
        endMud: 0.35,
        sp: { ...PINE, bark: [0.62, 0.43, 0.29], bark2: [0.6, 0.46, 0.35], furrow: [0.36, 0.24, 0.17] },
        xa: -12.0,
        xb: -0.9,
        r0: 0.5,
        r1: 0.44,
        notch: { a: 1.2, off: 0.5, step: 0.09 },
        occ: occ(1, 0.5),
        hide: buried(1, 0.9, 3.2),
        lichen: 0.3,
        scars: bands(21, 11.1, 0.47, 0.2, 2.2, 0.58),
        knots: knots(1.4, 4),
        marks: [
          ['laLog2', rd, 0.52],
          ['laLog7', white, 0.5],
        ],
      },
      (x, r) => {
        const z = IN - r - 0.24;
        return [rest(x, z, r), z];
      },
    );
    //
    const m2 = put(
      {
        seed: 72,
        grey: 0.8,
        age: 0.5,
        sp: SNAG,
        xa: -1.5,
        xb: -11.5,
        r0: 0.27,
        r1: 0.24,
        notch: { a: 0.3, off: 0.5, step: 0.07 },
        occ: () => 0.8,
        peel: 1,
        nA: [20, 12, 8],
        nL: [14, 8, 2],
        marks: [null, ['laLog8', rd, 0.4]],
      },
      (x, r) => valley(x, m0, m1, r),
    );
    //
    const isl = (m, l, a, w, k) => ({
      m,
      l,
      a,
      w,
      r: 0.45,
      tip: 0.3,
      blunt: k % 2,
      flip: k % 3 === 0,
      sk: k % 2 ? 0.3 : -0.3,
    });
    const isles = [
      ...fitRuns(
        [
          isl(0.3, 3.0, 1.5, 0.16, 1),
          isl(4.2, 2.6, 0.75, 0.14, 2),
          isl(7.6, 2.2, 1.7, 0.14, 3),
          isl(1.6, 1.8, 0.25, 0.1, 4),
        ],
        10.5,
        0.45,
        0,
        2.4,
        0.16,
      ),
      ...fitRuns(
        [isl(1.2, 2.6, -1.4, 0.15, 5), isl(5.6, 3.0, -0.8, 0.15, 6), isl(8.6, 1.6, -1.8, 0.12, 7)],
        10.5,
        0.45,
        -2.4,
        0,
        0.16,
      ),
    ];
    const t0 = put(
      {
        seed: 83,
        tone: [1.04, 1.08, 1.2],
        grey: 0.5,
        bgrey: 0.3,
        endK: 1.03,
        mud: [
          [0.3, 2.6, 1.2, 0.9, 0.7],
          [5.6, 7.6, -1.1, 0.9, 0.65],
        ],
        sp: {
          ...SPRUCE,
          depth: 0.03,
          pitch: 0.15,
          bark: [0.42, 0.33, 0.27],
          bark2: [0.48, 0.42, 0.37],
          furrow: [0.27, 0.2, 0.15],
          heart: [0.838, 0.688, 0.508],
          heart2: [0.734, 0.561, 0.396],
        },
        xa: -11.7,
        xb: -1.2,
        r0: 0.52,
        r1: 0.37,
        bend: [0.05, 0.04],
        irr: 0.05,
        flare: 0.9,
        moss: 0,
        bare: 1,
        isles,
        nA: [52, 28, 16],
        nL: [48, 24, 10],
        hide: (a) => Math.cos(a) < -0.6,
        notch: { a: 1.0, off: 0.5, step: 0.09 },
        occ: (t, a) => 1 - 0.4 * sat(-Math.cos(a) * 1.3 - 0.2),
        knots: [...knots(0.9, 4, 0.1), ...knots(-0.9, 3, 0.1)],
        marks: [
          ['laLog4', yel, 0.5],
          ['laLog6', blu, 0.46],
        ],
      },
      (x, r) => {
        const v = valley(x, m0, m1, r);
        return [Math.max(v[0], rest(x, v[1], r)), v[1]];
      },
    );
    const tops = BUNKS.map((x, i) =>
      blocks('bunk', () => bunk(g, R, x, [b0, b1, b2], [3.7, 3.85, 3.65][i]), { tol: 0.03 }),
    );
    //
    logs.forEach((G, i) =>
      tag(
        g,
        'load',
        'log' + i,
        () => buildLog(g, G, D),
        globalThis.LOADS_TAGS && {
          solid: (p) => {
            const x0 = Math.min(G.o.xa, G.o.xb),
              x1 = Math.max(G.o.xa, G.o.xb);
            if (p[0] < x0 + 0.1 || p[0] > x1 - 0.1) return 0;
            const t = G.tOf(p[0]),
              c = G.ctr(t),
              dy = p[1] - c[1],
              dz = p[2] - c[2];
            return Math.max(
              0,
              Math.min(G.base(t, Math.atan2(dz, dy)) - 0.02 - Math.hypot(dy, dz), p[1] - (G.o.seat || 0)),
            );
          },
        },
      ),
    );
    //
    const W = [
      [-3.4, 1, 0.06, 3.2],
      [-5.3, -1, -0.05, 3.2],
      [-7.7, 1, 0.04, 3.25],
      [-9.6, -1, -0.06, 3.2],
    ];
    const hang = [];
    {
      W.forEach(([x, s, sk, y], i) => {
        const P = wrapper(g, logs, x, { skew: sk });
        for (const sd of [s, -s]) {
          if (sd !== s && i % 2) continue;
          const q = onPath(P, y, sd);
          if (!q) continue;
          const out = norm([0, -q.t[2] * sd, q.t[1] * sd]);
          const c = binder(
            g,
            madd(q.p, q.t, -0.3),
            madd(q.p, q.t, 0.3),
            out,
            i % 2 ? [0.36, 0.25, 0.21] : [0.4, 0.35, 0.27],
          );
          if (sd === s) hang.push([c, sd, i]);
        }
      });
    }
    //
    BUNKS.forEach((x, i) => {
      if (i === 1) return;
      const [a, b] = tops[i],
        y = Math.min(a[1], b[1]) - 0.45;
      wrapper(g, logs, x, { anchor: [1.46, y] });
      //
      if (lod < 2)
        for (const t of [a, b]) {
          const f = (y - (TOPF - 0.1)) / (t[1] - TOPF + 0.1),
            cx = lerp(x, t[0], f),
            cz = lerp(Math.sign(t[2]) * SZ, t[2], f);
          chainS(g);
          B(g, cx - 0.11, y - 0.05, cz - 0.085, cx + 0.11, y + 0.05, cz + 0.085, 0.01);
        }
    });
    //
    for (const [c, sd, i] of hang)
      if (i !== 2) {
        const h = [c[0] - 0.05, 2.5, sd * 1.5];
        chainS(g);
        ties('drop', () => chain(g, [c, [c[0] - 0.03, 2.9, sd * 1.42], h], 0.18));
        tail(g, h, 1.1, {
          size: 0.2,
          phase: 0.15 + i * 0.27,
          dz: 0.0,
          dx: -0.15,
          col: [0.2, 0.19, 0.185],
          far: i === 0,
        });
      }
    tail(g, [-6.15, BT - 0.05, 1.5], 0.8, { size: 0.18, phase: 0.6, dz: 0.0 });
    tail(g, [-10.35, BT - 0.05, -1.5], 0.8, { size: 0.18, phase: 0.8, dz: 0.0 });
    //
    {
      const c = t0.at(-5.9),
        p = [-5.9, c.y + c.r * 0.93, c.z + c.r * 0.35];
      rot(g, p[0], p[1], p[2], xfMul(xfRX(0.5), xfRZ(-0.25)), () => {
        S(g, K.METAL, [0.6, 0.6, 0.6], 0.4);
        g.extrude(
          [
            [-0.1, -0.06],
            [0.1, -0.06],
            [0.06, 0.14],
            [-0.06, 0.14],
          ],
          -0.015,
          0.015,
          0.004,
        );
        S(g, K.WOOD, [0.78, 0.62, 0.42], 0.2);
        rod(g, [0, 0.1, 0], [-0.85, 0.16, 0], L(g, 0.022, 0.035, 0.05), 6);
      });
      if (lod < 2) {
        //
        const seat = (x) => {
          const t = m1.at(x),
            tt = m1.tOf(x);
          return [x, t.y + m1.base(tt, 0.25) + 0.05, t.z + 0.12];
        };
        const A = seat(-9.35),
          Bq = seat(-7.95),
          M = lerp3(A, Bq, 0.86),
          y = M[1],
          z = M[2];
        tag(g, 'rod', 'peavey', () => 0, { path: [A, Bq], trim: 0 });
        S(g, K.WOOD, [0.72, 0.56, 0.38], 0.3);
        rod(g, A, M, 0.03, 6);
        S(g, K.IRON, [0.25, 0.24, 0.23], 0.5);
        rod(g, M, Bq, 0.03, 6);
        g.tube(
          [
            [M[0] - 0.15, y + 0.01, z],
            [M[0] - 0.05, y + 0.13, z],
            [M[0] + 0.1, y + 0.1, z],
          ],
          0.015,
          4,
        );
      }
    }
    {
      const b = tops[0][0];
      strap(g, [b[0] - 0.14, b[1] - 0.3, b[2] + 0.12], 0.8, {
        w: 0.16,
        col: [0.56, 0.5, 0.4],
        kind: K.CLOTH,
        side: -1,
        back: 0.5,
        phase: 0.4,
      });
    }
    {
      const q = onPath(wrapper(g, logs, -9.6, { skew: -0.06, dry: 1 }), 3.1, 1);
      strap(g, [-9.68, 3.1, Math.max(1.3, q ? q.p[2] + 0.03 : 1.3)], 0.9, {
        w: 0.14,
        col: [0.55, 0.45, 0.32],
        side: 1,
        back: 0.45,
        phase: 0.9,
      });
    }
    //
    if (lod === 0)
      for (let i = 0; i < 36; i++) {
        const x = i < 18 ? lerp(-2.95, -0.7, R()) : lerp(-12.3, -10.05, R()),
          z = (R() * 2 - 1) * 1.2;
        S(g, R() < 0.7 ? K.BARK : K.WOOD, R() < 0.7 ? shade(FIR.bark, 0.7 + R() * 0.5) : FIR.wood2, 0.2);
        rot(g, x, TOPF + 0.095, z, xfRY(R() * 3), () =>
          g.box([0, 0, 0], [0.08 + R() * 0.25, 0.025, 0.04 + R() * 0.07], 0, { skip: '-y' }),
        );
      }
    gain(g, gv, [1.01, 1.03, 1.0][lod]);
    end(g);
  },
};

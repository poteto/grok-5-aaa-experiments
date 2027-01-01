import {
  add,
  sub,
  mul,
  mad,
  dot,
  cross,
  len,
  dist,
  norm,
  mix,
  mix3,
  clamp as cl,
  ss,
  gs,
  rot,
  perp,
  rng,
  noise,
  curve,
  g3,
  lum,
} from './v3.js';
import { makeFrame } from './frame.js';
import { coatOf, PALETTE } from './furlib.js';

export const DEF = {
  size: 0.97,
  wide: 1.18,
  lean: 0,
  tilt: 5,
  turn: 8,
  shift: [3, 0, -4],
  asym: 1,
  depth: 0.48,
  cupHigh: 0.6,
  hollowAt: 0.22,
  thickBase: 4.2,
  thickTip: 1.0,
  roll: 1,
  rollR: 3.0,
  fold: 0.6,
  foldAt: 0.14,
  tipRound: 0.7,
  bow: 0.75,
  inBow: 0.4,
  skew: -0.6,
  curl: 0.04,
  bulge: 1,
  twist: 0,
  ridge: 1,
  root: 30,
  bury: 1,
  buryAt: -0.05,
  seat: 0.55,
  inShare: 0.52,
  tuftLen: 1,
  tuftSweep: 1,
  tuftReach: 0.1,
  tuftFill: 0.72,
  locks: 0.8,
  lockN: 1,
  fringeLen: 1,
  lowLen: 1,
  wisps: 0.09,
  hollow: 1,
  hollowW: 0.4,
  shade: 1,
  backLen: 1,
  black: 0.6,
  blackSoft: 0.22,
  blackSlant: 0.1,
  rim: 0.9,
  rimW: 2.2,
  cream: [0.56, 0.44, 0.32],
  buff: [0.5, 0.35, 0.23],
  tan: [0.42, 0.25, 0.14],
  dusk: [0.1, 0.072, 0.056],
  soot: [0.012, 0.012, 0.013],
  sootBrown: [0.075, 0.045, 0.03],
  orange: null,
  tone: 0.92,
  warmth: 0,
  vary: 1.25,
  loose: 1,
  strayK: 1,
  subK: 0,
  tipDark: 0,
  weave: 0,
  backTick: 0,
  backLift: 1,
  palK: 0,
  full: 0,
  spill: 0,
  gap: 0,
  edgeFur: 0,
  rimShare: 0.08,
  tuftShare: 0.44,
  sootGloss: 0.12,
  sootOpen: 0.45,
  sootAbsorb: 2.0,
  sootAmb: 0.8,
  rimAbsorb: 0.7,
  baseGain: 1.0,
  cover: 1.1,
  hold: 0,
  swing: 60,
  ownPivot: 0,
};

export const VARIANTS = {
  b: {
    depth: 0.52,
    tipRound: 0.05,
    bow: 0.1,
    inBow: -0.3,
    skew: -0.25,
    turn: 12,
    wide: 1.06,
    lean: -2,
    tilt: 9,
    size: 0.95,
    tuftLen: 0.75,
    tuftReach: -0.2,
    tuftFill: 0.55,
    lowLen: 0.8,
    locks: 1.2,
    lockN: 0.65,
    fringeLen: 0.7,
    hollow: 1.4,
    hollowW: 0.55,
    shade: 1.2,
    black: 0.75,
    blackSoft: 0.1,
    rim: 1.4,
    rimW: 3.6,
    rimAbsorb: 1.0,
    backLen: 0.8,
    cream: [0.8, 0.72, 0.62],
    buff: [0.66, 0.55, 0.44],
    tan: [0.4, 0.28, 0.2],
    dusk: [0.05, 0.04, 0.036],
  },
};

export const COATS = {
  a: {
    tuftLen: 1.2,
    tuftReach: 0.3,
    tuftFill: 0.84,
    locks: 1.12,
    lockN: 1.05,
    lowLen: 1.35,
    fringeLen: 1.5,
    wisps: 0.14,
    subK: 0.6,
    loose: 1.1,
    strayK: 1.0,
    full: 1,
    spill: 0.8,
    gap: 1.1,
    edgeFur: 1.15,
    rimShare: 0.16,
    tuftShare: 0.52,
    inShare: 0.58,
    cover: 2.1,
    tone: 1.02,
    rim: 0.8,
    cream: [0.74, 0.62, 0.47],
    buff: [0.6, 0.43, 0.28],
    tan: [0.46, 0.27, 0.14],
    tipDark: 0.05,
    weave: 0.5,
    black: 0.66,
    backTick: 0.25,
    backLen: 1.2,
    backLift: 1.3,
    palK: 0.5,
    vary: 1.35,
  },
  b: {
    tuftLen: 1.15,
    tuftReach: 0.12,
    tuftFill: 0.74,
    locks: 1.1,
    lockN: 1.1,
    lowLen: 1.05,
    fringeLen: 1.15,
    wisps: 0.14,
    subK: 0.7,
    loose: 1.2,
    strayK: 1.5,
    cream: [0.74, 0.66, 0.54],
    buff: [0.62, 0.48, 0.32],
    tan: [0.5, 0.32, 0.16],
    dusk: [0.08, 0.065, 0.055],
    hollow: 1.15,
    tipDark: 0.15,
    black: 0.68,
    blackSoft: 0.16,
    rim: 1.1,
    rimW: 2.6,
    weave: 0.6,
    backTick: 0.4,
    backLen: 1.1,
    backLift: 1.2,
    palK: 0.8,
    vary: 1.2,
  },
};

const D2R = Math.PI / 180;
let KEEP = null;

function stockGrid(m, r) {
  const I = m.index,
    tris = [];
  for (let t = 0; t < I.length; t += 3) if (I[t] >= r.i0 && I[t] < r.i1) tris.push(t / 3);
  const nv = r.i1 - r.i0,
    nq = tris.length / 2;
  const quads = [];
  for (let q = 0; q < nq; q++) {
    const s = new Set();
    for (let k = 0; k < 6; k++) s.add(I[3 * tris[2 * q] + k]);
    quads.push([...s]);
  }
  let C = 0;
  for (let q = 2; q < nq; q++)
    if (q > 3 && quads[q].filter((v) => quads[0].includes(v)).length >= 2) {
      C = q + 1;
      break;
    }
  if (!C || nq % C || (nq / C + 1) * C !== nv) return { tris, G: null };
  const R = nq / C + 1,
    G = Array.from({ length: R }, () => new Int32Array(C));
  for (let i = 0; i < R - 1; i++)
    for (let j = 0; j < C; j++) {
      const A = quads[i * C + j],
        B = quads[i * C + ((j + 1) % C)],
        sh = A.filter((v) => B.includes(v));
      if (sh.length !== 2) return { tris, G: null };
      let up;
      if (i < R - 2) up = quads[(i + 1) * C + j].includes(sh[0]) ? sh[0] : sh[1];
      else up = G[i][(j + 1) % C] === sh[0] ? sh[1] : sh[0];
      const lo = up === sh[0] ? sh[1] : sh[0];
      G[i][(j + 1) % C] = lo;
      G[i + 1][(j + 1) % C] = up;
    }
  return { tris, G, R, C };
}

function fallback(ctx, O) {
  const F = ctx.A?.F || makeFrame(ctx.P?.frame);
  const r = ctx.range(5, 1)[0],
    P = ctx.base.pos,
    b = ctx.spec.bones[ctx.BI.earR1].head;
  let tip = g3(P, r.i0);
  for (let v = r.i0; v < r.i1; v++) if (dist(g3(P, v), b) > dist(tip, b)) tip = g3(P, v);
  const base = mad(b, norm(sub(tip, b)), 0.016);
  const lean = 27 * D2R,
    back = 2 * D2R,
    L = 0.086;
  const ax = norm([-Math.sin(back), Math.cos(lean), Math.sin(lean)]);
  const yaw = 30 * D2R;
  return { base, tip: mad(base, ax, L), open: [Math.cos(yaw), 0.05, Math.sin(yaw)], width: 0.66 * L, F };
}

function frameOf(ctx, O, side) {
  const E0 = ctx.A?.ear?.base && ctx.A.ear.tip ? ctx.A.ear : fallback(ctx, O);
  const F = ctx.A?.F || makeFrame(ctx.P?.frame);
  const mir = (p) => [p[0], p[1], Math.abs(p[2]) * side];
  let base = mir(E0.base),
    tip = mir(E0.tip);
  let open = E0.open
    ? norm([
        E0.open[0],
        E0.open[1],
        Math.abs(E0.open[2]) * side * (E0.open[2] * (E0.base[2] < 0 ? -1 : 1) < 0 ? -1 : 1),
      ])
    : [0.87, 0, 0.5 * side];
  const fw = F.F,
    up = F.U,
    out = [0, 0, side];
  const sh = O.shift || [0, 0, 0];
  const d = add(add(mul(fw, sh[0] / 1000), mul(up, sh[1] / 1000)), mul(out, sh[2] / 1000));
  base = add(base, d);
  tip = add(tip, d);
  let L = dist(base, tip) * O.size,
    ax = norm(sub(tip, base));
  const as = side < 0 ? O.asym : 0;
  const kLean = norm(cross(up, out)),
    kTilt = norm(cross(up, mul(fw, -1)));
  const turnAx = (v) => rot(rot(v, kLean, (O.lean + 1.5 * as) * D2R), kTilt, (O.tilt + 1.5 * as) * D2R);
  ax = norm(turnAx(ax));
  open = turnAx(open);
  L *= 1 - 0.012 * as;
  let f = perp(open, ax);
  let c = cross(ax, f);
  if (dot(c, out) < 0) c = mul(c, -1);
  const kT = norm(cross(f, c));
  f = norm(rot(f, kT, (O.turn + 3 * as) * D2R));
  c = cross(ax, f);
  if (dot(c, out) < 0) c = mul(c, -1);
  const W = (E0.width || 0.65 * L) * O.wide * 1000;
  tip = mad(base, ax, L);
  const toW = (a, cc, ff) => [
    base[0] + (ax[0] * a + c[0] * cc + f[0] * ff) / 1000,
    base[1] + (ax[1] * a + c[1] * cc + f[1] * ff) / 1000,
    base[2] + (ax[2] * a + c[2] * cc + f[2] * ff) / 1000,
  ];
  const dW = (a, cc, ff) => [
    ax[0] * a + c[0] * cc + f[0] * ff,
    ax[1] * a + c[1] * cc + f[1] * ff,
    ax[2] * a + c[2] * cc + f[2] * ff,
  ];
  const toL = (p) => {
    const q = mul(sub(p, base), 1000);
    return [dot(q, ax), dot(q, c), dot(q, f)];
  };
  return { side, base, tip, ax, c, f, fw, L: L * 1000, W, toW, dW, toL, given: E0 === ctx.A?.ear };
}

function makeShape(E, O) {
  const L = E.L,
    H = E.W / 2,
    sc = L / 85;
  const t0 = (-O.root * sc) / L;
  const ib = O.inBow,
    ob = O.bow;
  const end = mix(0.1, 0.2, cl(O.tipRound));
  const tri = (w0, b) => {
    const K = [
      [-0.5, 0.5 * w0],
      [-0.3, 0.72 * w0],
      [-0.15, 0.88 * w0],
      [-0.03, 0.98 * w0],
      [0.06, w0],
    ];
    for (const t of [0.15, 0.25, 0.35, 0.45, 0.55, 0.65, 0.75, 0.85, 0.92, 1]) {
      const x = (t - 0.06) / 0.94;
      K.push([t, w0 * (1 - (1 - end) * x) * (1 + 0.3 * b * Math.sin(Math.PI * x))]);
    }
    return curve(K);
  };
  const cIn = tri(0.98, ib),
    cOut = tri(1.08, ob);
  const foldK = (t) => O.fold * gs(t, O.foldAt, 0.075);
  const notchK = (t) => O.fold * gs(t, O.foldAt + 0.12, 0.045);
  const capOf = (cv) => {
    const ta = mix(0.95, 0.84, cl(O.tipRound)),
      w0 = cv(ta),
      len = 1 - ta;
    const sl = (Math.max(0, (cv(ta - 0.06) - w0) / 0.06) * len) / w0;
    const p = 2.2;
    const slopeAt = (x0) => (Math.pow(x0, p - 1) * (1 - x0)) / (1 - Math.pow(x0, p));
    let lo = 0,
      hi = 0.95;
    for (let i = 0; i < 20; i++) {
      const md = (lo + hi) / 2;
      if (slopeAt(md) < sl) lo = md;
      else hi = md;
    }
    const x0 = lo,
      n0 = Math.pow(1 - Math.pow(x0, p), 1 / p);
    return {
      ta,
      f: (t) =>
        t <= ta ? cv(t) : (w0 * Math.pow(Math.max(0, 1 - Math.pow(x0 + (1 - x0) * cl((t - ta) / len), p)), 1 / p)) / n0,
    };
  };
  const capI = capOf(cIn),
    capO = capOf(cOut);
  const side = (cp, t) => cp.f(t);
  const wIn = (t) => Math.max(0.5, H * side(capI, t));
  const wOut = (t) => Math.max(0.5, H * (side(capO, t) + 0.06 * foldK(t) - 0.03 * notchK(t)));
  const cen = (t) => H * O.skew * (cl(t) - 0.6) * 0.6 - H * 0.04;
  const Dmax = O.depth * E.W;
  const cD = curve([
    [-0.5, 0.7],
    [-0.2, 0.92],
    [0, 1],
    [0.2, 0.97],
    [O.cupHigh * 0.8, 0.8],
    [mix(O.cupHigh, 1, 0.45), 0.45],
    [0.92, 0.2],
    [1, 0.06],
  ]);
  const dep = (t) => Math.min(Dmax * cD(t), 0.75 * (wIn(t) + wOut(t)));
  const thick = (t) => mix(O.thickBase, O.thickTip, Math.pow(cl(t), 0.8)) * sc + 2.5 * sc * ss(0.05, -0.2, t);
  const bend = (t) => L * O.curl * ss(0.45, 1, t) ** 2;
  const twist = (t) => -O.twist * D2R * (1 - ss(0.0, 0.6, t));
  const NS = 72;
  function section(t) {
    const wi = wIn(t),
      wo = wOut(t),
      D = Math.max(0.3, dep(t)),
      cx = cen(t);
    const close = ss(0.02, -0.3, t);
    const Th = mix(mix(55, 72, ss(0.9, 0.25, t)), 150, close) * D2R;
    const pts = [];
    const NB = 44,
      bowl = [];
    const xm = Th < Math.PI / 2 ? Math.sin(Th) : 1,
      ym = 1 - Math.cos(Th);
    const hw = 0.5 * (wi + wo);
    for (let i = 0; i <= NB; i++) {
      const s = -1 + (2 * i) / NB,
        th = s * Th;
      let x = Math.sin(th) / xm,
        y = (Math.cos(Th) - Math.cos(th)) / ym;
      const k = O.hollowAt * (1 - close) * 0.8;
      x = x + k * (1 - x * x) * 0.9;
      bowl.push([x * hw, y * D]);
    }
    const curl = (p, q, ang, r, n, dir) => {
      const o = [];
      let tx = p[0] - q[0],
        ty = p[1] - q[1];
      const l = Math.hypot(tx, ty) || 1;
      tx /= l;
      ty /= l;
      let x = p[0],
        y = p[1];
      for (let i = 1; i <= n; i++) {
        const da = (dir * ang) / n,
          rr = r * (1 - (0.3 * i) / n),
          st = Math.abs(da) * rr;
        const cs = Math.cos(da),
          sn = Math.sin(da),
          mx = tx * Math.cos(da / 2) - ty * Math.sin(da / 2),
          my = tx * Math.sin(da / 2) + ty * Math.cos(da / 2);
        x += mx * st;
        y += my * st;
        [tx, ty] = [tx * cs - ty * sn, tx * sn + ty * cs];
        o.push([x, y]);
      }
      return o;
    };
    const lim = Math.min(1, hw / (12 * sc));
    const rollA = O.roll * mix(115, 25, ss(0.1, 0.8, t)) * D2R * (1 - 0.85 * close) * ss(1.0, 0.9, t);
    const rollR = Math.max(0.6, O.rollR * sc * mix(1.15, 0.45, ss(0.1, 0.9, t)) * lim);
    const inner = curl(bowl[0], bowl[1], Math.max(0.05, rollA), rollR, 14, -1).reverse();
    const fk = foldK(t);
    const outA = (mix(28, 8, ss(0.2, 0.8, t)) + 70 * fk) * D2R * (1 - 0.8 * close) * ss(1.0, 0.9, t);
    const outR = Math.max(0.6, (2.2 + 1.8 * fk) * sc * lim);
    const outer = curl(bowl[NB], bowl[NB - 1], Math.max(0.05, outA), outR, 10, 1);
    pts.push(...inner, ...bowl, ...outer);
    let lo = 1e9,
      hi = -1e9;
    for (const p of pts) {
      lo = Math.min(lo, p[0]);
      hi = Math.max(hi, p[0]);
    }
    const th = thick(t),
      a0 = cx - wi + th * 0.5,
      a1 = cx + wo - th * 0.5,
      k = Math.max(0.2, a1 - a0) / (hi - lo);
    const f0 = O.seat * D + bend(t);
    for (const p of pts) {
      p[0] = a0 + (p[0] - lo) * k;
      p[1] += f0;
    }
    const acc = [0];
    for (let i = 1; i < pts.length; i++)
      acc.push(acc[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const tot = acc[acc.length - 1] || 1,
      S = new Float32Array(2 * (NS + 1));
    let j = 0;
    for (let i = 0; i <= NS; i++) {
      const d = (tot * i) / NS;
      while (j < acc.length - 2 && acc[j + 1] < d) j++;
      const w = cl((d - acc[j]) / Math.max(1e-9, acc[j + 1] - acc[j]));
      S[2 * i] = mix(pts[j][0], pts[j + 1][0], w);
      S[2 * i + 1] = mix(pts[j][1], pts[j + 1][1], w);
    }
    const N = new Float32Array(2 * (NS + 1));
    for (let i = 0; i <= NS; i++) {
      const a = Math.max(0, i - 1),
        b = Math.min(NS, i + 1),
        tx = S[2 * b] - S[2 * a],
        ty = S[2 * b + 1] - S[2 * a + 1],
        l = Math.hypot(tx, ty) || 1;
      N[2 * i] = -ty / l;
      N[2 * i + 1] = tx / l;
    }
    const T = new Float32Array(NS + 1);
    for (let i = 0; i <= NS; i++) {
      const s = i / NS,
        e = Math.min(s, 1 - s) * tot;
      let v = th * (0.75 + 0.35 * Math.sin(Math.PI * s));
      v += O.roll * 1.6 * sc * gs(s * tot, 5 * sc, 5 * sc) * (1 - ss(0.3, 0.8, t)) * lim;
      v += 2.2 * sc * fk * gs((1 - s) * tot, 4 * sc, 4 * sc);
      v += O.bulge * 2.5 * sc * gs(t, 0.08, 0.2) * gs(s, 0.5, 0.25);
      v *= mix(0.55, 1, ss(0, 3 * sc, e));
      T[i] = Math.min(v, 0.6 * (wi + wo) * 0.5 + 0.3);
    }
    return { t, S, N, T, tot, cx, wi, wo, D, f0, s0: acc[inner.length] / tot, s1: acc[inner.length + NB] / tot };
  }
  const NT = 96,
    tab = [],
    kT = NT / (1 - t0);
  for (let i = 0; i <= NT; i++) tab.push(section(mix(t0, 1, i / NT)));
  const sec = (t) => tab[cl(Math.round((t - t0) * kT), 0, NT)];
  const CS = new Float64Array(NT + 1),
    SN = new Float64Array(NT + 1),
    OX = new Float64Array(NT + 1),
    OF = new Float64Array(NT + 1);
  for (let i = 0; i <= NT; i++) {
    const tw = twist(tab[i].t);
    CS[i] = Math.cos(tw);
    SN[i] = Math.sin(tw);
  }
  const lerpT = (A, t) => {
    const x = cl((t - t0) * kT, 0, NT - 1e-4),
      i = x | 0;
    return A[i] + (A[i + 1] - A[i]) * (x - i);
  };
  const ridgeAt = (t, s) => O.ridge * 2.2 * sc * gs(t, 0.2 + 0.08 * (s - 0.5), 0.06) * gs(s, 0.55, 0.22);
  function at(t, s, off, out) {
    const x = cl((t - t0) * kT, 0, NT - 1e-4),
      i = x | 0,
      w = x - i,
      y = cl(s, 0, 1) * NS,
      j = Math.min(NS - 1, y | 0),
      v = y - j;
    const A = tab[i],
      B = tab[i + 1],
      a0 = (1 - w) * (1 - v),
      a1 = (1 - w) * v,
      b0 = w * (1 - v),
      b1 = w * v,
      jj = 2 * j;
    const AS = A.S,
      BS = B.S,
      AN = A.N,
      BN = B.N;
    let px = AS[jj] * a0 + AS[jj + 2] * a1 + BS[jj] * b0 + BS[jj + 2] * b1,
      py = AS[jj + 1] * a0 + AS[jj + 3] * a1 + BS[jj + 1] * b0 + BS[jj + 3] * b1;
    let nx = AN[jj] * a0 + AN[jj + 2] * a1 + BN[jj] * b0 + BN[jj + 2] * b1,
      ny = AN[jj + 1] * a0 + AN[jj + 3] * a1 + BN[jj + 1] * b0 + BN[jj + 3] * b1;
    const l = Math.sqrt(nx * nx + ny * ny) || 1;
    nx /= l;
    ny /= l;
    const th = A.T[j] * a0 + A.T[j + 1] * a1 + B.T[j] * b0 + B.T[j + 1] * b1;
    let o = off * th * 0.5;
    if (off > 0 && t < 0.45) o += ridgeAt(t, s) * off;
    px += nx * o;
    py += ny * o;
    const cs = CS[i] + (CS[i + 1] - CS[i]) * w,
      sn = SN[i] + (SN[i + 1] - SN[i]) * w;
    out[0] = t * L;
    out[1] = px * cs - py * sn + OX[i] + (OX[i + 1] - OX[i]) * w;
    out[2] = px * sn + py * cs + OF[i] + (OF[i + 1] - OF[i]) * w;
    out[3] = nx * cs - ny * sn;
    out[4] = nx * sn + ny * cs;
    return out;
  }
  const un = (t, c, f) => {
    const cs = lerpT(CS, t),
      sn = lerpT(SN, t);
    c -= lerpT(OX, t);
    f -= lerpT(OF, t);
    return [c * cs + f * sn, -c * sn + f * cs];
  };
  const unD = (t, c, f) => {
    const cs = lerpT(CS, t),
      sn = lerpT(SN, t);
    return [c * cs + f * sn, -c * sn + f * cs];
  };
  const tw2 = (t, c, f) => {
    const cs = lerpT(CS, t),
      sn = lerpT(SN, t);
    return [c * cs - f * sn + lerpT(OX, t), c * sn + f * cs + lerpT(OF, t)];
  };
  const bury = (dir, amt, ta, span) => {
    for (let i = 0; i <= NT; i++) {
      const t = tab[i].t,
        k = t >= ta ? (1 - cl((t - ta) / span)) ** 2 : 1 + (2 * (ta - t)) / span;
      OX[i] = dir[0] * amt * k;
      OF[i] = dir[1] * amt * k;
    }
  };
  for (const q of tab) {
    const M = 24,
      fl = new Float32Array(M + 1).fill(-1e9);
    q.lo = q.cx - q.wi;
    q.hi = q.cx + q.wo;
    let top0 = -1e9,
      top1 = -1e9;
    for (let i = 0; i <= NS; i++) {
      const s = i / NS,
        x = q.S[2 * i] + q.N[2 * i] * q.T[i] * 0.5,
        y = q.S[2 * i + 1] + q.N[2 * i + 1] * q.T[i] * 0.5;
      if (s < 0.4) top0 = Math.max(top0, q.S[2 * i + 1]);
      if (s > 0.6) top1 = Math.max(top1, q.S[2 * i + 1]);
      if (s < q.s0 || s > q.s1) continue;
      const b = cl(Math.round(((x - q.lo) / (q.hi - q.lo)) * M), 0, M);
      fl[b] = Math.max(fl[b], y);
    }
    for (let b = 0; b <= M; b++)
      if (fl[b] < -1e8) {
        let p = b - 1,
          n = b + 1;
        while (p >= 0 && fl[p] < -1e8) p--;
        while (n <= M && fl[n] < -1e8) n++;
        fl[b] = p < 0 && n > M ? q.f0 : p < 0 ? top0 : n > M ? top1 : mix(fl[p], fl[n], (b - p) / (n - p));
      }
    q.fl = fl;
    q.top0 = top0;
    q.top1 = top1;
    q.mid = 0.5 * (q.lo + q.hi);
    q.hw = 0.5 * (q.hi - q.lo);
  }
  const uOf = (t, x) => {
    const q = sec(t);
    return (x - q.mid) / q.hw;
  };
  const xOf = (t, u) => {
    const q = sec(t);
    return q.mid + u * q.hw;
  };
  const floor = (t, u) => {
    const q = sec(t),
      x = cl((u + 1) / 2) * 24,
      i = Math.min(23, x | 0);
    return mix(q.fl[i], q.fl[i + 1], x - i);
  };
  const chord = (t, u) => {
    const q = sec(t);
    return mix(q.top0, q.top1, cl((u + 1) / 2));
  };
  const sOf = (t, u) => {
    const q = sec(t),
      x = q.mid + u * q.hw;
    let best = 0.5,
      bd = 1e9;
    for (let i = 0; i <= NS; i++) {
      const s = i / NS;
      if (s < q.s0 - 0.02 || s > q.s1 + 0.02) continue;
      const d = Math.abs(q.S[2 * i] - x);
      if (d < bd) {
        bd = d;
        best = s;
      }
    }
    return best;
  };
  return { t0, sc, at, sec, un, unD, tw2, bury, uOf, xOf, floor, chord, sOf, dep, Dmax, thick, foldK, wIn, wOut };
}

function makeMarks(E, S, O, orange) {
  const seed = E.side * 7.3;
  const warm = (c) => [c[0] * (1 + 0.06 * O.warmth), c[1], c[2] * (1 - 0.15 * O.warmth)].map((v) => v * O.tone);
  const cream = warm(O.cream),
    buff = warm(O.buff),
    tan = warm(O.tan);
  const hc = (t) => O.hollowAt + 0.06 - 0.12 * ss(0.3, 0.8, t);
  const hollow = (t, u) => {
    const w = O.hollowW * mix(1.25, 0.7, ss(0.2, 0.8, t));
    return cl(
      gs(u, hc(t), w) * ss(0.02, 0.25, t) * (1 - ss(0.62, 0.9, t)) + 0.55 * gs(u, 0.15, 0.45) * gs(t, 0.14, 0.12),
    );
  };
  const nz = (t, u, k = 1) => noise(t * 9 * k + seed, u * 3 * k, seed);
  const black = (t, u, j = 0) => {
    const e = 1 - O.black - O.blackSlant * u + 0.05 * nz(t, u * 2.5, 0.8) + j;
    return ss(e - O.blackSoft, e + O.blackSoft, t);
  };
  const rim = (t, u, edge, j = 0) => {
    const inner = u < 0;
    const on = inner ? ss(0.4, 0.75, t) : 0.6 * ss(0.65, 0.92, t);
    const w = O.rimW * S.sc * mix(0.4, 1.3, ss(0.45, 1, t)) * (inner ? 1.1 : 0.8);
    const br = 0.85 + 0.8 * noise(t * 16 + seed, inner ? 1.5 : 7.5, 3.3);
    return cl(
      O.rim * Math.max(on * (1 - ss(w * 0.2, w * 1.7, edge / Math.max(0.35, br) + j * 1.2)), 0.8 * ss(0.95, 1.0, t)),
    );
  };
  const back = (t, u, j = 0) => {
    const b = black(t, u, j);
    const o = mul(orange, O.baseGain);
    return b < 0.5 ? mix3(o, O.sootBrown, b * 2) : mix3(O.sootBrown, O.soot, b * 2 - 1);
  };
  const lining = (t, u) => {
    let c = mix3(buff, tan, cl(0.8 * (1 - ss(0.0, 0.4, t)) + 0.5 * ss(-0.5, -1, u) * (1 - ss(0.4, 0.8, t))));
    c = mix3(c, cream, 0.5 * ss(0.3, 0.7, t));
    return mix3(c, O.dusk, cl(hollow(t, u) * O.hollow));
  };
  const cup = (t, u, d) =>
    cl(
      O.shade *
        (0.5 * (1 - cl(t)) ** 1.4 * (0.4 + 0.6 * d) + 0.3 * d * (1 - 0.4 * cl(t)) + 0.55 * hollow(t, u) * O.hollow),
    );
  return { cream, buff, tan, hc, hollow, black, rim, back, lining, cup, nz };
}

function headFur(ctx, E) {
  const { C, K, m } = ctx;
  let c = [0, 0, 0],
    n = 0;
  const L = ctx.strands[0] || [];
  for (let i = 0; i < L.length; i += 2) {
    const s = L[i],
      o = 3 * m.index[3 * C.tri[s]],
      dx = m.pos[o] - E.base[0],
      dy = m.pos[o + 1] - E.base[1],
      dz = m.pos[o + 2] - E.base[2];
    if (dx * dx + dy * dy + dz * dz > 0.045 * 0.045) continue;
    const q = g3(C.color, K * s + K - 2),
      l = lum(q);
    if (l < 0.08 || l > 0.4 || q[2] > 0.5 * q[0]) continue;
    c = add(c, q);
    n++;
  }
  return n > 20 ? mul(c, 1 / n) : [0.33, 0.165, 0.083];
}

function skinAt(ctx, E) {
  const P = ctx.m.pos;
  let best = -1e9;
  for (let v = 0; v < ctx.n; v++) {
    if (ctx.part[v]) continue;
    const dx = (P[3 * v] - E.base[0]) * 1000,
      dy = (P[3 * v + 1] - E.base[1]) * 1000,
      dz = (P[3 * v + 2] - E.base[2]) * 1000;
    if (dx * dx + dy * dy + dz * dz > 3600) continue;
    const a = dx * E.ax[0] + dy * E.ax[1] + dz * E.ax[2],
      r2 = dx * dx + dy * dy + dz * dz - a * a;
    if (r2 < 100 && a > best) best = a;
  }
  return best > -1e8 ? best : 0;
}

function headField(ctx, E) {
  const A = ctx.A;
  if (A?.skin && A.F) {
    const k = A.F.mm * 1000,
      F = A.F;
    const skin = (p) => A.skin(...F.toSkull(p)) * k;
    const coat = (p) => {
      const q = F.toSkull(p),
        s = A.skin(...q),
        c = A.coat ? A.coat(...q) : s - 5;
      return (s + 0.6 * (c - s)) * k;
    };
    const prof = (p) => {
      const q = F.toSkull(p);
      let d = 1e9;
      for (let w = 0; w <= Math.abs(q[2]) + 1; w += 6) {
        const s = A.skin(q[0], q[1], w),
          c = A.coat ? A.coat(q[0], q[1], w) : s - 5;
        d = Math.min(d, s + 0.7 * (c - s));
      }
      return d * k;
    };
    return { skin, coat, prof };
  }
  const P = ctx.m.pos,
    G = 24,
    R = 60,
    H = new Float32Array(G * G).fill(-1e9);
  for (let v = 0; v < ctx.n; v++) {
    if (ctx.part[v]) continue;
    const p = g3(P, v);
    if (dist(p, E.base) > 0.09) continue;
    const l = E.toL(p),
      i = Math.floor(((l[1] + R) / (2 * R)) * G),
      j = Math.floor(((l[2] + R) / (2 * R)) * G);
    if (i >= 0 && j >= 0 && i < G && j < G) H[i * G + j] = Math.max(H[i * G + j], l[0]);
  }
  const skin = (p) => {
    const l = E.toL(p),
      i = cl(Math.floor(((l[1] + R) / (2 * R)) * G), 0, G - 1),
      j = cl(Math.floor(((l[2] + R) / (2 * R)) * G), 0, G - 1);
    const h = H[i * G + j];
    return h < -1e8 ? 20 : (l[0] - h) * 0.8;
  };
  return { skin, coat: (p) => skin(p) - 5, prof: (p) => skin(p) - 5 };
}

function seatRoot(ctx, E, S, O, HF) {
  const q = new Float64Array(5),
    W = (t, s) => {
      S.at(t, s, -1, q);
      return E.toW(q[0], q[1], q[2]);
    };
  const p = E.base,
    e = 0.004,
    g = [0, 1, 2].map((k) => {
      const a = p.slice(),
        b = p.slice();
      a[k] += e;
      b[k] -= e;
      return HF.skin(a) - HF.skin(b);
    });
  let dc = -dot(g, E.c),
    df = -dot(g, E.f);
  const l = Math.hypot(dc, df);
  if (l < 1e-3 || !(O.bury > 0)) return 0;
  dc /= l;
  df /= l;
  if (dc > -0.5) {
    dc = -0.8;
    df *= 0.6 / Math.max(0.6, Math.abs(df));
    const l2 = Math.hypot(dc, df);
    dc /= l2;
    df /= l2;
  }
  const ta = O.buryAt,
    span = 0.35;
  const worst = (t) => {
    let w = -1e9;
    for (let i = 0; i <= 12; i++) w = Math.max(w, HF.skin(W(t, i / 12)));
    return w;
  };
  let amt = 0;
  for (let it = 0; it < 6; it++) {
    S.bury([dc, df], amt, ta, span);
    const w = Math.max(worst(ta) - 2, worst(ta - 0.18) + 5);
    if (w <= 0.3) break;
    amt = Math.min(amt + w * 1.1, 12 * S.sc);
  }
  amt *= O.bury;
  S.bury([dc, df], amt, ta, span);
  return amt;
}

function landmarks(E, S, HF) {
  const q = new Float64Array(5),
    W = (t, s, o) => {
      S.at(t, s, o, q);
      return E.toW(q[0], q[1], q[2]);
    };
  const leave = (s, o, f) => {
    for (let t = S.t0; t < 0.8; t += 0.01) {
      const p = W(t, s, o);
      if (f(p) > 0) return p;
    }
    return W(0.3, s, o);
  };
  const sec = S.sec(0.1);
  let notch = leave(sec.s1, 0, HF.coat);
  for (const s of [mix(sec.s0, sec.s1, 0.7), mix(sec.s0, sec.s1, 0.85), 1]) {
    const p = leave(s, 0, HF.coat);
    if (p[1] < notch[1]) notch = p;
  }
  {
    const l = E.toL(notch),
      lo = -0.06 * E.L;
    if (l[0] < lo) notch = E.toW(lo, l[1], l[2]);
  }
  let back = null;
  for (let t = 0.8; t > S.t0; t -= 0.01) {
    let r = null;
    for (let k = 0; k <= 16; k++) {
      const p = W(t, k / 16, -1);
      if (!r || dot(p, E.fw) < dot(r, E.fw)) r = p;
    }
    r = mad(r, E.fw, -0.002 * S.sc);
    back = r;
    if (HF.prof(r) < 0) break;
  }
  const c = S.sec(1),
    [cx, cf] = S.tw2(1, c.mid, c.f0);
  return { tip: E.toW(E.L + 1, cx, cf), notch, back };
}

export function build(ctx) {
  KEEP = null;
  const coat = coatOf(ctx.P);
  const O = {
    ...DEF,
    ...(VARIANTS[ctx.P?.variant] || {}),
    ...(coat && !ctx.P?.ears?.plain ? COATS[coat] : {}),
    ...(ctx.P?.ears || {}),
  };
  const pal = coat ? { ...PALETTE[coat], ...(ctx.P.pal || {}) } : null;
  const { m, C, K } = ctx,
    I = m.index;
  const rec = {
    kind: new Uint8Array(C.count),
    cup: new Float32Array(K * C.count),
    open: new Float32Array(K * C.count),
    clump: new Float32Array(2 * C.count),
    vcup: new Map(),
    O,
  };
  const out = [],
    info = { ears: [] };
  let area0 = 0;
  const bySide = { 1: [], '-1': [] };
  const R1 = ctx.range(5, 1)[0];
  for (const s of ctx.strands[5]) {
    const v = I[3 * C.tri[s]];
    bySide[v >= R1.i0 && v < R1.i1 ? 1 : -1].push(s);
    let l = 0;
    for (let i = 1; i < K; i++) l += dist(g3(C.pos, K * s + i), g3(C.pos, K * s + i - 1));
    area0 += l * C.width[s];
  }
  let area1 = 0;
  for (const side of [1, -1]) {
    const r = ctx.range(5, side)[0];
    if (!r) continue;
    const E = frameOf(ctx, O, side);
    const skin = skinAt(ctx, E);
    const Os = { ...O, root: Math.max(O.root, ((-skin + 16) * 85) / E.L) };
    Os.root = Math.min(Os.root, 40);
    const S = makeShape(E, Os),
      HF = headField(ctx, E);
    const buried = seatRoot(ctx, E, S, O, HF);
    const LM = landmarks(E, S, HF);
    if (side > 0 && ctx.A) ctx.A.earShape = { tip: LM.tip, notch: LM.notch, back: LM.back };
    let orange = O.orange || headFur(ctx, E);
    if (pal && O.palK > 0 && !O.orange) {
      const p = mix3(pal.face, pal.shoulder, 0.5),
        k = lum(orange) / lum(p);
      orange = mix3(orange, mul(p, k), O.palK);
    }
    O.tick = pal ? pal.tick : O.cream;
    const Mk = makeMarks(E, S, O, orange);
    const G = shell(ctx, r, E, S, Mk, O, rec);
    area1 += groom(ctx, E, S, Mk, G, O, bySide[side], rec, area0 / 2);
    const b1 = ctx.BI[side > 0 ? 'earR1' : 'earL1'],
      b2 = ctx.BI[side > 0 ? 'earR2' : 'earL2'];
    const B = ctx.spec.bones;
    const r4 = (p) => p.map((v) => +v.toFixed(5));
    out.push({
      side,
      bone: b1,
      bone2: b2,
      pivot: r4(E.base),
      pivot2: r4(E.toW(0.45 * E.L, 0, 0)),
      root: r4(E.base),
      c: r4(E.base),
      base: r4(E.base),
      tip: r4(E.tip),
      pivot0: r4(Array.from(B[b1].head)),
      joint: r4(E.toW(0.45 * E.L, 0, 0)),
      joint0: r4(Array.from(B[b2].head)),
      axis: r4(E.ax),
      open: r4(E.f),
      across: r4(E.c),
      width: +(E.W / 1000).toFixed(4),
      notch: r4(LM.notch),
      back: r4(LM.back),
    });
    info.ears.push({
      side,
      L: +E.L.toFixed(1),
      W: +E.W.toFixed(1),
      deep: +S.Dmax.toFixed(1),
      lean: +(Math.atan2(Math.abs(E.ax[2]), E.ax[1]) / D2R).toFixed(1),
      yaw: +(Math.atan2(Math.abs(E.f[2]), E.f[0]) / D2R).toFixed(1),
      skin: +skin.toFixed(1),
      bury: +buried.toFixed(1),
      moved: +(dist(E.base, B[b1].head) * 1000).toFixed(1),
      given: E.given,
    });
  }
  const cap = area0 * O.cover;
  if (area1 > cap) {
    const k = Math.max(0.6, cap / area1);
    for (const s of ctx.strands[5]) C.width[s] *= k;
    area1 *= k;
  }
  info.area = +(area1 / Math.max(area0, 1e-9)).toFixed(2);
  ctx.fx.ears = out;
  ctx.fx.earsK = {
    absorb: O.sootAbsorb,
    amb: O.sootAmb,
    hold: O.hold,
    swing: O.swing,
    ownPivot: O.ownPivot,
    head: ctx.BI.head,
  };
  ctx.fx.info.ears = info;
  KEEP = rec;
}

function shell(ctx, r, E, S, Mk, O, rec) {
  const { m } = ctx,
    I = m.index,
    L = E.L;
  let { tris, G, R, C } = stockGrid(m, r);
  const nv = r.i1 - r.i0;
  const b1 = ctx.BI[E.side > 0 ? 'earR1' : 'earL1'],
    b2 = ctx.BI[E.side > 0 ? 'earR2' : 'earL2'],
    hb = ctx.BI.head;
  if (!G) throw new Error('ear shell is not the expected grid');
  const P0 = ctx.base.pos;
  const rowMid = G[R >> 1];
  let first = -1;
  for (let j = 0; j < C; j++)
    if (Math.round(m.mat[4 * rowMid[j]]) === 5 && Math.round(m.mat[4 * rowMid[(j + C - 1) % C]]) !== 5) {
      first = j;
      break;
    }
  if (first < 0) first = 0;
  let nIn = 0;
  while (nIn < C && Math.round(m.mat[4 * rowMid[(first + nIn) % C]]) === 5) nIn++;
  if (nIn < 4) nIn = C >> 1;
  let start = first;
  if (Math.round(m.mat[4 * G[2][(first + C - 1) % C]]) === 5) {
    start = (first + C - 1) % C;
    nIn++;
  }
  const e0 = g3(P0, rowMid[start]),
    e1 = g3(P0, rowMid[(start + nIn - 1) % C]);
  const flip = Math.abs(e0[2]) - e0[0] > Math.abs(e1[2]) - e1[0];
  const col = (j) => (flip ? (start + nIn - 1 - j + 2 * C) % C : (start + j) % C);
  const grid = G.map((row) => Int32Array.from({ length: C }, (_, j) => row[col(j)]));
  const nOut = C - nIn;
  const prof = G.map((row) => {
    const w = [0, 0, 0];
    const v = row[col(nIn >> 1)];
    for (let k = 0; k < 4; k++) {
      const b = m.boneIdx[4 * v + k],
        x = m.boneW[4 * v + k];
      if (b === b1) w[1] += x;
      else if (b === b2) w[2] += x;
      else w[0] += x;
    }
    const s = w[0] + w[1] + w[2] || 1;
    return w.map((x) => x / s);
  });
  const ts = [];
  const nRoot = 4;
  for (let i = 0; i < nRoot; i++) ts.push(mix(S.t0, 0, i / nRoot));
  const nUp = R - nRoot;
  for (let i = 0; i < nUp; i++) {
    const x = i / (nUp - 1);
    ts.push(1 - (1 - x) * (1 - 0.45 * x * x));
  }
  ts[R - 1] = 1;
  const sp = (x) => x - 0.045 * Math.sin(2 * Math.PI * x);
  const sIn = (j) => 0.012 + 0.976 * sp(j / (nIn - 1));
  const sOut = (j) => 1 - sp(j / (nOut - 1));
  const q = new Float64Array(5);
  const vt = new Map();
  for (let i = 0; i < R; i++) {
    const t = ts[i],
      sec = S.sec(t);
    const x = cl((t - S.t0) / (1 - S.t0)) * (R - 1),
      xi = Math.min(R - 2, x | 0),
      w = prof[xi].map((v, k) => mix(v, prof[xi + 1][k], x - xi));
    const ord = [
      [hb, w[0]],
      [b1, w[1]],
      [b2, w[2]],
    ].sort((a, b) => b[1] - a[1]);
    for (let j = 0; j < C; j++) {
      const v = grid[i][j],
        inner = j < nIn,
        s = inner ? sIn(j) : sOut(j - nIn);
      S.at(t, s, inner ? 1 : -1, q);
      let a = q[0],
        c = q[1],
        f = q[2];
      if (!inner && (j === nIn || j === C - 1)) {
        S.at(t, s, 0, q);
        const q2 = S.at(t, s === 0 ? 0.03 : 0.97, 0, new Float64Array(5));
        const dc = q[1] - q2[1],
          df = q[2] - q2[2],
          l = Math.hypot(dc, df) || 1,
          e = 0.45 * S.thick(t);
        c = q[1] + (dc / l) * e;
        f = q[2] + (df / l) * e;
      }
      if (i === R - 1) {
        const [ux, uf] = S.un(t, c, f),
          q0 = S.sec(t);
        const [c2, f2] = S.tw2(t, mix(ux, q0.mid, 0.7), mix(uf, q0.f0, 0.7));
        c = c2;
        f = f2;
      }
      const p = E.toW(a, c, f);
      m.pos.set(p, 3 * v);
      const [ux, uf] = S.un(t, c, f),
        u = cl(S.uOf(t, ux), -1, 1);
      const edge = Math.min(Math.min(s, 1 - s) * sec.tot, (1 - t) * L);
      let colr, ao, id, th;
      if (inner) {
        const d = cl((S.chord(t, u) - uf) / Math.max(2, sec.D));
        const cp = Mk.cup(t, u, d),
          rm = Mk.rim(t, u, edge);
        colr = mix3(mul(Mk.lining(t, u), 0.62), O.soot, 0.6 * rm);
        ao = mix(0.85, 0.4, cp);
        id = 5;
        th = 0.0012 + 0.003 * (1 - cl(t)) + 0.004 * Mk.hollow(t, u);
        rec.vcup.set(v, Math.max(0.02, cp));
      } else {
        let b = Mk.black(t, u);
        let wrap = (1 - ss(0.0, 0.16, s)) * (1 - ss(0.3, 0.6, t));
        if (O.edgeFur > 0) wrap = Math.max(wrap, (1 - ss(0.02, 0.14, Math.min(s, 1 - s))) * (1 - ss(0.45, 0.75, t)));
        colr = mul(mix3(Mk.back(t, u), Mk.tan, 0.8 * wrap), 0.8);
        b *= 1 - 0.8 * wrap;
        ao = 0.7;
        id = 0;
        th = 0.004;
        rec.vcup.set(v, 0.05 + 0.9 * b * mix(O.rimAbsorb, 1, ss(0, 0.08, Math.min(s, 1 - s))));
      }
      m.color.set(colr, 3 * v);
      m.mat[4 * v] = id;
      m.mat[4 * v + 1] = ao;
      m.mat[4 * v + 2] = th;
      m.mat[4 * v + 3] = 0;
      for (let k = 0; k < 4; k++) {
        m.boneIdx[4 * v + k] = k < 3 && ord[k][1] > 0.001 ? ord[k][0] : 0;
        m.boneW[4 * v + k] = k < 3 && ord[k][1] > 0.001 ? ord[k][1] : 0;
      }
      ctx.dom && (ctx.dom[v] = ord[0][0]);
      m.comb.set(norm(inner ? E.dW(0.8, 0.6 * (u < 0.3 ? 1 : -0.6), 0.1) : E.dW(1, -0.2 * u, 0)), 3 * v);
      vt.set(v, { t, s, u, inner, id });
    }
  }
  const acc = new Map();
  for (const v of vt.keys()) acc.set(v, [0, 0, 0]);
  for (const tr of tris) {
    const a = I[3 * tr],
      b = I[3 * tr + 1],
      c = I[3 * tr + 2],
      A = g3(m.pos, a),
      n = cross(sub(g3(m.pos, b), A), sub(g3(m.pos, c), A));
    for (const v of [a, b, c]) {
      const o = acc.get(v);
      o[0] += n[0];
      o[1] += n[1];
      o[2] += n[2];
    }
  }
  let chk = 0;
  for (let i = 6; i < R - 6; i++) chk += dot(norm(acc.get(grid[i][nIn >> 1])), E.f);
  const sg = chk < 0 ? -1 : 1;
  for (const [v, n] of acc) m.nrm.set(norm(mul(n, sg)), 3 * v);
  const cell = new Map();
  for (let i = 0; i < R; i++) for (let j = 0; j < C; j++) cell.set(grid[i][j], [i, j]);
  const quads = Array.from({ length: (R - 1) * C }, () => []);
  for (const tr of tris) {
    const cs = [0, 1, 2].map((k) => cell.get(I[3 * tr + k]));
    const i = Math.min(cs[0][0], cs[1][0], cs[2][0]);
    let js = cs.map((c) => c[1]);
    const j = js.includes(0) && js.includes(C - 1) ? C - 1 : Math.min(...js);
    quads[i * C + j].push(tr);
  }
  const QT = quads.map((Q, n) => {
    const i = (n / C) | 0,
      j = n % C;
    return Q.map((tr) => {
      const cs = [0, 1, 2].map((k) => {
        const c = cell.get(I[3 * tr + k]);
        return [c[0] - i, c[1] - j];
      });
      const [A, B, Cc] = cs,
        det = (B[0] - A[0]) * (Cc[1] - A[1]) - (Cc[0] - A[0]) * (B[1] - A[1]);
      return [tr, A[0], A[1], B[0] - A[0], B[1] - A[1], Cc[0] - A[0], Cc[1] - A[1], 1 / det];
    });
  });
  const SI = Array.from({ length: nIn }, (_, j) => sIn(j)),
    SO = Array.from({ length: nOut }, (_, j) => sOut(j));
  const rowOf = new Int32Array(257),
    inOf = new Int32Array(257),
    outOf = new Int32Array(257);
  for (let k = 0; k <= 256; k++) {
    const t = mix(S.t0, 1, k / 256),
      s = k / 256;
    let i = 0;
    while (i < R - 2 && ts[i + 1] < t) i++;
    rowOf[k] = i;
    let j = 0;
    while (j < nIn - 2 && SI[j + 1] < s) j++;
    inOf[k] = j;
    let o = 0;
    while (o < nOut - 2 && SO[o + 1] > s) o++;
    outOf[k] = o;
  }
  const locate = (t, s, inner) => {
    let i = rowOf[cl((((t - S.t0) / (1 - S.t0)) * 256) | 0, 0, 256)];
    while (i < R - 2 && ts[i + 1] < t) i++;
    const ft = cl((t - ts[i]) / (ts[i + 1] - ts[i])),
      sk = cl((s * 256) | 0, 0, 256);
    let j, fs;
    if (inner) {
      j = inOf[sk];
      while (j < nIn - 2 && SI[j + 1] < s) j++;
      fs = cl((s - SI[j]) / (SI[j + 1] - SI[j]));
    } else {
      let k = outOf[sk];
      while (k > 0 && SO[k] < s) k--;
      fs = cl((SO[k] - s) / (SO[k] - SO[k + 1]));
      j = nIn + k;
    }
    const Q = QT[i * C + j];
    for (const T of Q) {
      const x = ft - T[1],
        y = fs - T[2],
        w1 = (x * T[6] - T[5] * y) * T[7],
        w2 = (T[3] * y - x * T[4]) * T[7];
      if (w1 >= -1e-4 && w2 >= -1e-4 && w1 + w2 <= 1 + 1e-4) return { tr: T[0], w1: cl(w1), w2: cl(w2) };
    }
    return { tr: Q[0][0], w1: 0.33, w2: 0.33 };
  };
  return { grid, ts, R, C, nIn, locate, vt, tris };
}

function groom(ctx, E, S, Mk, G, O, list, rec, area0) {
  const { m, C, K } = ctx,
    I = m.index,
    L = E.L,
    sc = S.sc;
  const rnd = rng(E.side > 0 ? 9173 : 4421);
  const gau = () => (rnd() + rnd() + rnd() - 1.5) * 1.4;
  const q = new Float64Array(5);
  const wide = Math.sqrt(16000 / Math.max(2000, list.length));
  let area = 0,
    li = 0;
  const root = (t, s, inner) => {
    const { tr, w1, w2 } = G.locate(t, s, inner),
      a = I[3 * tr],
      b = I[3 * tr + 1],
      c = I[3 * tr + 2],
      w0 = 1 - w1 - w2;
    const A3 = 3 * a,
      B3 = 3 * b,
      C3 = 3 * c,
      MP = m.pos,
      MN = m.nrm;
    const p = [
      w0 * MP[A3] + w1 * MP[B3] + w2 * MP[C3],
      w0 * MP[A3 + 1] + w1 * MP[B3 + 1] + w2 * MP[C3 + 1],
      w0 * MP[A3 + 2] + w1 * MP[B3 + 2] + w2 * MP[C3 + 2],
    ];
    const n = norm([
      w0 * MN[A3] + w1 * MN[B3] + w2 * MN[C3],
      w0 * MN[A3 + 1] + w1 * MN[B3 + 1] + w2 * MN[C3 + 1],
      w0 * MN[A3 + 2] + w1 * MN[B3 + 2] + w2 * MN[C3 + 2],
    ]);
    const l = E.toL(p),
      [x, f] = S.un(l[0] / L, l[1], l[2]);
    const nl = [dot(n, E.ax), dot(n, E.c), dot(n, E.f)],
      [nx, nf] = S.unD(l[0] / L, nl[1], nl[2]);
    return { tr, w1, w2, p, n, a: l[0], x, f, nl: [nl[0], nx, nf], t: l[0] / L, u: cl(S.uOf(l[0] / L, x), -1.1, 1.1) };
  };
  const emit = (R, pts, o) => {
    const s = list[li++];
    if (s === undefined) return;
    C.tri[s] = R.tr;
    C.bary[2 * s] = R.w1;
    C.bary[2 * s + 1] = R.w2;
    C.nrm.set(o.n || R.n, 3 * s);
    let l = 0,
      prev = R.p;
    for (let i = 0; i < K; i++) {
      const w = i / (K - 1),
        P = pts[i],
        o3 = 3 * (K * s + i);
      let W = R.p;
      if (i) {
        const [c, f] = S.tw2(P[0] / L, P[1], P[2]);
        W = E.toW(P[0], c, f);
        const dx = W[0] - prev[0],
          dy = W[1] - prev[1],
          dz = W[2] - prev[2];
        l += Math.sqrt(dx * dx + dy * dy + dz * dz);
        prev = W;
      }
      C.pos[o3] = W[0];
      C.pos[o3 + 1] = W[1];
      C.pos[o3 + 2] = W[2];
      const col = o.col(w, P);
      C.color[o3] = col[0];
      C.color[o3 + 1] = col[1];
      C.color[o3 + 2] = col[2];
      C.ao[K * s + i] = cl(o.ao(w));
      rec.cup[K * s + i] = cl(o.cup(w, P));
      rec.open[K * s + i] = o.open ? o.open(w) : -1;
    }
    C.width[s] = o.w * wide;
    C.opacity[s] = 1;
    C.gloss[s] = o.gloss;
    if (C.groom?.on) C.groom.on[s] = 0;
    ctx.own[s] = 1;
    rec.kind[s] = o.kind;
    rec.clump[2 * s] = o.cl ?? 0.5;
    rec.clump[2 * s + 1] = o.cl2 ?? 0.5;
    area += l * C.width[s];
  };
  const bez = (A, B, Cc) => {
    const o = [];
    for (let i = 0; i < K; i++) {
      const w = i / (K - 1),
        a = (1 - w) ** 2,
        b = 2 * w * (1 - w),
        c = w * w;
      o.push([a * A[0] + b * B[0] + c * Cc[0], a * A[1] + b * B[1] + c * Cc[1], a * A[2] + b * B[2] + c * Cc[2]]);
    }
    return o;
  };
  const keepIn = (P, gap = 0.8, lim = 1.02) => {
    const t = cl(P[0] / L, S.t0, 0.995);
    let u = S.uOf(t, P[1]);
    if (Math.abs(u) > lim) {
      u = Math.sign(u) * lim;
      P[1] = S.xOf(t, u);
    }
    const fl = S.floor(t, u) + gap * sc;
    if (P[2] < fl) P[2] = fl;
    return P;
  };
  const depthOf = (P) => {
    const t = cl(P[0] / L, S.t0, 1),
      u = cl(S.uOf(t, P[1]), -1, 1),
      ch = S.chord(t, u),
      fl = S.floor(t, u);
    return [t, u, cl((ch - P[2]) / Math.max(3, ch - fl))];
  };
  const frontAt = (t, u, k) => {
    const ch = S.chord(t, u),
      fl = S.floor(t, u);
    return mix(fl, ch, k);
  };
  const nIn = Math.round(list.length * O.inShare),
    nOut = list.length - nIn;
  const nTuft = Math.round(nIn * O.tuftShare),
    nLow = Math.round(nIn * 0.13),
    nFr = Math.round(nIn * 0.14),
    nLine = nIn - nTuft - nLow - nFr;
  function family(n, nLocks, make) {
    const locks = [];
    let tot = 0;
    for (let i = 0; i < nLocks; i++) {
      const Lk = make((i + rnd()) / nLocks);
      Lk.tone = gau();
      Lk.cl = rnd();
      Lk.cl2 = rnd();
      Lk.g = cl(O.locks * (0.4 + 0.5 * rnd()), 0, 0.95) * (Lk.soft ? 0.6 : 1);
      Lk.wt = 0.6 + 0.8 * rnd();
      tot += Lk.wt;
      locks.push(Lk);
      if (O.subK > 0)
        Lk.sub = [0, 1, 2].map(() => ({
          d: [gau() * Lk.j, gau() * Lk.j, gau() * Lk.j * 0.6],
          l: 0.85 + 0.3 * rnd(),
          tone: gau(),
        }));
    }
    let left = n;
    locks.forEach((Lk, i) => {
      const cnt = i === locks.length - 1 ? left : Math.min(left, Math.round((n * Lk.wt) / tot));
      left -= cnt;
      for (let h = 0; h < cnt; h++) {
        const R = root(cl(Lk.t + gau() * Lk.rt, S.t0 + 0.02, 0.97), cl(Lk.s + gau() * Lk.rs, 0.015, 0.985), true);
        const A = [R.a, R.x, R.f];
        const under = rnd() < 0.3,
          stray = rnd() < 0.1 * O.strayK,
          sb = Lk.sub ? Lk.sub[(rnd() * 3) | 0] : null;
        let lk = (under ? 0.7 : 1) * (0.62 + 0.6 * rnd()) * (stray ? 1.2 : 1);
        if (sb) lk = mix(lk, (under ? 0.7 : 1) * sb.l * (0.9 + 0.2 * rnd()) * (stray ? 1.2 : 1), O.subK);
        const g = under ? Lk.g * 0.4 : stray ? 0.1 : Lk.g;
        const off = sub(A, Lk.A);
        const js = Lk.j * (stray ? 2.4 : 1) * O.loose * (sb && !stray ? 1 - 0.4 * O.subK : 1),
          jit = [gau() * js * 1.3, gau() * js, gau() * js * 0.8];
        if (sb) for (let k = 0; k < 3; k++) jit[k] += sb.d[k] * O.subK;
        const tip = add(add(Lk.T, mul(off, 1 - g)), jit);
        const mid = add(add(Lk.M, mul(off, 1 - 0.5 * g)), mul(jit, 0.5));
        const T = keepIn(add(A, mul(sub(tip, A), lk)), 1.2, Lk.lim || 0.97),
          M = keepIn(add(A, mul(sub(mid, A), lk)), 1.5, Lk.lim || 1.05);
        if (under) {
          T[2] -= 2.5 * sc;
          keepIn(T, 0.6);
        }
        if (T[0] > L * 0.975) {
          T[0] = L * (0.965 + 0.015 * rnd());
          keepIn(T, 0.8, 0.9);
        }
        const pts = bez(A, M, T);
        for (let k = 1; k < K - 1; k++) keepIn(pts[k], 0.5, Lk.lim || 1.08);
        const tone =
            (Lk.tone * (0.16 + 0.06 * O.gap) + gau() * 0.12 + (sb ? sb.tone * (0.1 + 0.05 * O.gap) * O.subK : 0)) *
            O.vary,
          gain = 2 ** tone * (under ? 0.78 - 0.2 * O.gap : 1) * (1 + O.gap * 0.5 * ((Lk.fill ?? 0.8) - 0.8));
        const [tt, tu, td] = depthOf(T),
          [rt, ru, rd] = depthOf(A);
        const into = cl(Mk.hollow(tt, tu) * O.hollow) * (stray ? 0.15 : 0.4);
        const c0 = Lk.c0,
          c1 = into > 0.02 ? mix3(Lk.c1, O.dusk, into) : Lk.c1;
        const cupR = Mk.cup(rt, ru, rd),
          cupT =
            Mk.cup(tt, tu, td) * (Lk.open ?? 0.7) * (1 - 0.4 * O.full) -
            0.3 * tone +
            (under ? 0.15 + 0.1 * O.gap : 0) +
            0.06 +
            O.gap * cl(0.9 - (Lk.fill ?? 0.9), -0.1, 0.4);
        const dt = O.tipDark > 0 && !under && rnd() < O.tipDark ? 0.55 : 0;
        emit(R, pts, {
          kind: 4,
          w: (under ? 0.0003 : 0.00021) * (0.8 + 0.4 * rnd()) * (Lk.w || 1) * (1 + 0.35 * O.full),
          gloss: under ? 0.2 : 0.3 + 0.25 * rnd(),
          cl: Lk.cl,
          cl2: Lk.cl2,
          col: (w) => {
            const c = mul(mix3(c0, c1, ss(0, 0.8, w)), gain * mix(0.65 - 0.2 * O.gap, 1.04 + 0.06 * O.gap, w));
            return dt && w > 0.7 ? mix3(c, O.dusk, (dt * (w - 0.7)) / 0.3) : c;
          },
          ao: (w) => mix(0.5, 0.92, w) * (under ? 0.85 : 1),
          cup: (w) => mix(cupR, cupT, ss(0.05, 0.85, w)),
        });
      }
    });
  }
  const nL = (k) => Math.max(4, Math.round(k * O.lockN));
  const P3 = (t, u, k) => [t * L, S.xOf(t, u), frontAt(t, u, k)];
  const guide = (t, s) => {
    S.at(t, s, 1, q);
    const [x, f] = S.un(t, q[1], q[2]);
    return [q[0], x, f];
  };
  const spillLock = (t, s, A, sg, rise) => {
    const ts = Math.min(0.8, t + rise),
      out = (1.5 + 3 * rnd()) * sc * O.spill * mix(1, 0.5, ss(0.3, 0.7, t)),
      tm = mix(t, ts, 0.5);
    const at = (tt, o, f) => [tt * L, S.xOf(tt, sg) + sg * o, S.chord(tt, sg) + f];
    return {
      t,
      s,
      rt: 0.03,
      rs: 0.03,
      A,
      M: at(tm, -1 * sc, 2.5 * sc),
      T: at(ts, out, 1.5 * sc * gau()),
      j: 2.6 * sc,
      lim: 1.4,
      soft: 1,
      fill: 1,
      open: 0.4,
      c0: mix3(Mk.buff, Mk.tan, 0.5),
      c1: mix3(mix3(Mk.cream, Mk.buff, 0.5), Mk.tan, 0.6 * ss(0.3, 0.65, t)),
    };
  };
  family(nTuft, nL(64), (x) => {
    const t = mix(0.04, 0.86, x ** 1.15),
      sec = S.sec(t);
    const band = rnd();
    const s = band < 0.5 ? mix(0.02 + 0.06 * ss(0.4, 0.8, t), sec.s0 + 0.12, rnd()) : S.sOf(t, mix(-0.8, -0.1, rnd()));
    const A = guide(t, s),
      u0 = cl(S.uOf(t, A[1]), -1, 1);
    const lenK = O.tuftLen * (1 + 0.12 * O.full * (1 - ss(0.4, 0.8, t))) * mix(1, 0.55, ss(0.4, 0.9, t));
    const rise = (mix(0.14, 0.3, rnd()) * lenK) / Math.max(0.6, O.tuftSweep) + 0.04 * ss(0.5, 0.9, t);
    const reach = O.tuftReach + (Mk.hc(t) - O.hollowAt - 0.06) + 0.22 * gau() + (band < 0.5 ? -0.22 : 0.04);
    const t1 = Math.min(0.96, t + rise * (0.7 + 0.6 * rnd()));
    const u1 = Math.min(0.75, mix(u0, Math.max(reach, u0 + 0.35), cl(O.tuftSweep * (0.7 + 0.45 * rnd()), 0, 1.3)));
    const fill = O.tuftFill + 0.22 * gau() - (band < 0.5 ? -0.12 : 0.15);
    const T = P3(t1, u1, fill - 0.15 + 0.1 * O.full),
      tm = mix(t, t1, 0.5),
      M = P3(tm, mix(u0, u1, 0.45), Math.min(1.12 + 0.15 * O.full, fill + 0.2));
    if (O.spill > 0 && band < 0.5 && t < 0.55 && rnd() < 0.35 * O.spill) return spillLock(t, s, A, -1, rise * 0.75);
    const low = cl(1 - ss(0.05, 0.5, t)) * 0.8 + (band < 0.3 ? 0.35 : 0) * (1 - ss(0.5, 0.85, t));
    return {
      t,
      s,
      rt: 0.04,
      rs: 0.04,
      A,
      M,
      T,
      j: 2.0 * sc,
      fill,
      c0: mix3(Mk.buff, Mk.tan, cl(low + 0.2)),
      c1: mix3(Mk.cream, Mk.buff, cl(low * 0.8 + 0.3 * ss(0.7, 0.95, t))),
    };
  });
  family(nLow, nL(16), (x) => {
    const t = mix(-0.08, 0.16, rnd()),
      u0 = mix(-0.8, 0.7, x),
      s = S.sOf(t, u0),
      A = guide(t, s);
    const t1 = t + mix(0.2, 0.32, rnd()) * O.lowLen * (u0 > 0 ? 0.75 : 1),
      u1 = u0 + mix(0.05, 0.35, rnd()) * (u0 > 0.2 ? -0.6 : 1);
    const fill = (u0 > -0.1 ? 0.55 : 0.8) + 0.1 * gau() + 0.1 * O.full;
    const T = P3(t1, u1, fill),
      M = P3(mix(t, t1, 0.5), mix(u0, u1, 0.5), fill + 0.1);
    const dk = u0 > -0.1 ? 0.6 : 0.15;
    return {
      t,
      s,
      rt: 0.04,
      rs: 0.04,
      A,
      M,
      T,
      j: 1.8 * sc,
      open: 0.8,
      c0: mix3(Mk.tan, O.dusk, dk),
      c1: mix3(mix3(Mk.buff, Mk.tan, 0.5), O.dusk, dk * 0.7),
    };
  });
  family(nFr, nL(28), (x) => {
    const t = mix(0.12, 0.85, x),
      sec = S.sec(t),
      s = mix(sec.s1 - 0.1, 0.975, rnd()),
      A = guide(t, s),
      u0 = cl(S.uOf(t, A[1]), -1, 1);
    const k = O.fringeLen * mix(1, 0.6, ss(0.4, 0.9, t));
    const t1 = Math.min(0.97, t + 0.13 * k * (0.7 + 0.6 * rnd())),
      u1 = Math.max(Mk.hc(t1) + 0.22 + 0.12 * gau(), u0 - mix(0.2, 0.45, rnd()) * k);
    const fill = 0.7 + 0.15 * gau();
    const T = P3(t1, u1, fill),
      M = P3(mix(t, t1, 0.5), mix(u0, u1, 0.45), fill + 0.12);
    const low = 1 - ss(0.1, 0.45, t);
    if (O.spill > 0 && t < 0.58 && rnd() < 0.4 * O.spill) return spillLock(t, s, A, 1, 0.14 * k * (0.8 + 0.5 * rnd()));
    return {
      t,
      s,
      rt: 0.035,
      rs: 0.03,
      A,
      M,
      T,
      j: 1.6 * sc,
      open: 0.85,
      c0: mix3(Mk.buff, Mk.tan, 0.4 + 0.5 * low),
      c1: mix3(Mk.cream, Mk.buff, 0.45 + 0.5 * low),
      w: 0.95,
    };
  });
  for (let h = 0; h < nLine; h++) {
    let t, s, u;
    for (let k = 0; k < 6; k++) {
      t = mix(-0.1, 0.97, rnd());
      s = mix(0.02, 0.98, rnd());
      const sec = S.sec(t);
      if (rnd() < sec.tot / (E.W * 1.5) + 0.25) break;
    }
    const R = root(t, s, true);
    u = R.u;
    const A = [R.a, R.x, R.f];
    const sec = S.sec(t),
      edge = Math.min(Math.min(s, 1 - s) * sec.tot, (1 - t) * L);
    const hol = Mk.hollow(t, u),
      rm = Mk.rim(t, u, edge, gau());
    const wisp = hol > 0.3 && rnd() < O.wisps * 2.5;
    let ln =
      mix(11, 6, ss(0.3, 0.95, t)) *
      sc *
      (0.7 + 0.6 * rnd()) *
      mix(1, 0.75, hol) *
      (1 + 0.25 * O.full * (1 - ss(0.6, 0.95, t)));
    if (wisp) ln *= 1.9;
    if (rm > 0.4) ln *= 0.6;
    const dirU = wisp ? (u < Mk.hc(t) + 0.1 ? 1.1 : -0.7) : (u < Mk.hc(t) ? 0.7 : -0.4) * (1 - 0.6 * hol);
    let d = norm([1, dirU * mix(1, 0.5, ss(0.5, 0.95, t)) + 0.35 * gau(), 0]);
    const lift = (wisp ? 0.45 : 0.25 + 0.15 * O.full * (1 - hol * 0.5)) + 0.1 * rnd();
    const T = keepIn(
      [A[0] + d[0] * ln, A[1] + d[1] * ln, A[2] + R.nl[2] * ln * lift + ln * 0.1],
      0.8,
      rm > 0.4 ? 1.04 : 0.98,
    );
    T[1] += R.nl[1] * ln * lift * 0.5;
    if (T[0] > L * 0.99) {
      T[0] = L * 0.985 + 1.5 * rnd();
      keepIn(T, 0.5, 0.9);
    }
    const M = add(mix3(A, T, 0.5), mul(R.nl, ln * 0.12));
    const base = wisp ? mix3(Mk.buff, Mk.cream, 0.4) : Mk.lining(t + 0.05 * gau(), u + 0.12 * gau());
    const c = mix3(mul(base, wisp ? 0.85 : 0.85 + 0.1 * O.full), O.soot, rm),
      g = 2 ** (0.15 * gau() * O.vary);
    const [tt, tu, td] = depthOf(T),
      cR = Mk.cup(t, u, 1),
      cT = Mk.cup(tt, tu, wisp ? td * 0.6 : Math.max(td, 0.8));
    emit(R, bez(A, M, T), {
      kind: rm > 0.5 ? 2 : 4,
      w: (wisp ? 0.0002 : 0.00028) * (0.85 + 0.3 * rnd()) * (1 + 0.2 * O.full),
      gloss: rm > 0.5 ? O.sootGloss : 0.3,
      col: (w) => mul(c, g * mix(0.8, 1.05, w)),
      ao: (w) => mix(0.5, 0.85, w),
      cup: (w) => (rm > 0.5 ? rm * O.rimAbsorb : mix(cR, cT, w)),
      open: rm > 0.5 ? (w) => mix(O.sootOpen, O.sootOpen + 0.2, w) : null,
    });
  }
  const nRim = Math.round(nOut * O.rimShare);
  for (let h = 0; h < nOut; h++) {
    const isRim = h < nRim;
    let t, s;
    if (isRim) {
      t = mix(0.0, 0.995, rnd() ** 0.8);
      const e = 0.05 * rnd() ** 1.5;
      s = rnd() < 0.5 ? e : 1 - e;
    } else
      for (let k = 0; k < 8; k++) {
        t = mix(Math.max(S.t0, -0.2), 0.995, rnd());
        s = rnd();
        if (rnd() < S.sec(t).tot / (E.W * 1.6) + 0.12) break;
      }
    const R = root(t, s, false),
      A = [R.a, R.x, R.f],
      u = R.u,
      sec = S.sec(t);
    const edge = Math.min(s, 1 - s) * sec.tot;
    const grp = noise(t * 14, s * 9, E.side * 3.1);
    let j = 0.07 * grp + 0.08 * gau();
    let b = Mk.black(t, u, j);
    if (O.weave > 0 && b > 0.02 && b < 0.98) {
      const pick = rnd() < b + 0.15 ? 1 : -1;
      j += pick * O.blackSoft * (pick > 0 ? 1.0 : 0.6) * O.weave;
      b = Mk.black(t, u, j);
    }
    const wrap = (1 - ss(0.04, 0.22, s)) * (1 - ss(0.35, 0.68, t + j));
    const wrapO = (1 - ss(0.03, 0.16, 1 - s)) * (1 - ss(0.5, 0.85, t + j));
    let ln =
      mix(15, 6.5, ss(-0.05, 0.55, t)) *
      mix(1, 0.75, ss(0.6, 1, t)) *
      sc *
      O.backLen *
      (0.75 + 0.5 * rnd()) *
      (1 + 0.12 * grp);
    ln *= mix(Math.min(1, 0.7 + 0.3 * O.edgeFur * (1 - ss(0.5, 0.8, t))), 1, ss(0, 6 * sc, edge));
    if (O.edgeFur > 0) ln /= mix(1, O.backLen, ss(0.5, 0.85, t));
    const t1 = Math.min(1.0, t + ln / L),
      over = Math.max(0, t + ln / L - 1) * L;
    const s1 = cl(s + (0.5 - s) * 0.04 + 0.012 * gau() + 0.01 * grp, 0, 1);
    S.at(t1, s1, -1, q);
    let [x1, f1] = S.un(t1, q[1], q[2]);
    const lift =
      ln *
      mix(0.32, 0.16, ss(0, 0.5, t)) *
      (0.7 + 0.6 * rnd()) *
      (O.edgeFur > 0 ? mix(O.backLift, 1, ss(0.5, 0.85, t)) : O.backLift);
    const [nx1, nf1] = S.unD(t1, -q[3], -q[4]);
    let T = [t1 * L + Math.min(over * 0.3, 1.2 * sc), x1 + nx1 * lift, f1 + nf1 * lift];
    const soft = isRim && O.edgeFur > 0 && t < 0.85;
    if (soft) {
      const sg = s < 0.5 ? -1 : 1,
        tf = noise(t * 22 + E.side * 5, sg * 3.3, 1.7),
        k = O.edgeFur;
      const fade = 1 - ss(0.55, 0.85, t);
      ln = mix(10, 5, ss(0.1, 0.9, t)) * sc * k * (0.7 + 0.5 * rnd()) * (1 + 0.3 * tf) * (sg > 0 ? 1.1 : 1);
      const outw =
          Math.max(0.05, mix(0.36, 0.22, ss(0.2, 0.8, t)) * (0.6 + 0.8 * rnd()) + 0.12 * tf) * mix(0.4, 1, fade),
        te = Math.min(0.97, t + (ln * 0.85) / L);
      T = [te * L, S.xOf(te, sg) + sg * ln * outw, A[2] + ln * (0.2 * gau() + 0.2 * Math.max(wrap, wrapO))];
    } else if (isRim) {
      const sg = s < 0.5 ? -1 : 1;
      ln *= 0.75;
      const over2 = Math.max(wrap, wrapO);
      const conv = -sg * 0.35 * ss(0.4, 1, t);
      T = [
        A[0] + ln * 0.9,
        A[1] + conv * ln + sg * ln * mix(0.1 + 0.22 * rnd(), -0.5, over2),
        A[2] + ln * (0.05 + 0.2 * gau() + 0.45 * over2),
      ];
      if (T[0] > L + 1.2 * sc) T[0] = L + 1.2 * sc * rnd();
    }
    const M = add(mix3(A, T, 0.5), mul(R.nl, lift * 0.6));
    let c = Mk.back(t, u, j),
      cTip = Mk.back(t + (0.5 * ln) / L, u, j + 0.03);
    let wk = Math.max(0.9 * wrap, 0.8 * wrapO);
    if (soft) wk = Math.max(wk, 0.9 * (1 - ss(0.45, 0.75, t + j)) * (0.7 + 0.3 * rnd()));
    if (wk > 0) {
      c = mix3(c, Mk.tan, wk);
      cTip = mix3(cTip, Mk.buff, wk);
      b *= 1 - wk;
    }
    const g = 2 ** ((0.12 * grp + 0.12 * gau()) * O.vary * (1 + b));
    const bb = Math.max(b, Mk.black(t + (0.5 * ln) / L, u, j + 0.03) * (1 - wk));
    const tk = O.backTick > 0 && bb < 0.3 && !isRim && rnd() < O.backTick,
      tc = tk ? mul(O.tick, 0.8) : null;
    emit(R, bez(A, M, T), {
      kind: 2,
      w: 0.00029 * (0.85 + 0.3 * rnd()) * (soft ? 0.75 : 1),
      gloss: mix(0.55, O.sootGloss * (0.6 + 0.8 * rnd()), bb),
      cl: 0.5 + 0.3 * grp,
      cl2: rnd(),
      col: (w) => {
        const q = mul(mix3(c, cTip, w), g * mix(0.85, 1.05, w));
        return !tk ? q : w > 0.9 ? mix3(q, O.sootBrown, 0.6) : w > 0.6 ? mix3(q, tc, 0.45) : q;
      },
      ao: (w) => mix(0.65, 0.95, w),
      cup: () => bb * mix(O.rimAbsorb, 1, ss(0, 5 * sc, edge)),
      open: (w) => mix(1, O.sootOpen + 0.25 * w, bb),
    });
  }
  return area;
}

const q8 = (v) => (v <= 0 ? 0 : v >= 1 ? 255 : (v * 255 + 0.5) | 0);
const u32 = (A) =>
  A instanceof ArrayBuffer ? new Uint32Array(A) : new Uint32Array(A.buffer, A.byteOffset, A.byteLength >> 2);
export function packed(ctx, P) {
  const S = KEEP;
  KEEP = null;
  if (!S || !P.order || !P.head) return;
  const hu = u32(P.head),
    pu = u32(P.pts),
    mu = u32(P.mesh),
    K = P.K;
  for (let i = 0; i < P.nc; i++) {
    const s = P.order[i],
      kd = S.kind[s];
    if (!kd) continue;
    const o = 12 * i,
      was = (hu[o + 11] >> 8) & 255,
      b = hu[o + 7];
    hu[o + 11] = ((hu[o + 11] & ~0xff00) | (kd << 8)) >>> 0;
    const c1 = q8(S.clump[2 * s]),
      c2 = q8(S.clump[2 * s + 1]);
    for (let k = 0; k < K; k++) {
      const p = 4 * (b + k),
        w = pu[p + 3],
        op = S.open[K * s + k];
      const x = op < 0 ? w & 255 : q8(op);
      pu[p + 3] = (x | (c1 << 8) | (c2 << 16) | (q8(S.cup[K * s + k]) << 24)) >>> 0;
      if (was === 0 && k < 3) pu[p + 1] = (pu[p + 1] & 0xffff) >>> 0;
    }
  }
  for (const [v, c] of S.vcup) if (v < P.n) mu[24 * v + 15] = q8(c);
}

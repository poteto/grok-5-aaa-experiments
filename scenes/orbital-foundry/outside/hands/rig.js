import * as __L1 from '../../lib/l1snap.js';
//
//
import { wrapFingers } from './wrap.js';
import {
  D2R,
  add,
  sub,
  mul,
  madd,
  dot,
  cross,
  len,
  norm,
  mix,
  lerp,
  clamp,
  sstep,
  perp,
  rotv,
  ID3,
  ap,
  apT,
  mm,
  rx,
  ry,
  rz,
  raxis,
  tr,
} from './math.js';

export const DIGITS = ['thumb', 'index', 'middle', 'ring', 'little'];

//
//
export const FINGERS = [
  { name: 'index', base: [0.0455, -0.001, 0.097], L: [0.046, 0.031, 0.031], w: 0.0158, h: 0.0153, fan: 3, cant: -5 },
  { name: 'middle', base: [0.0152, 0.004, 0.102], L: [0.049, 0.034, 0.032], w: 0.016, h: 0.0155, fan: 1, cant: -1 },
  { name: 'ring', base: [-0.0152, 0.002, 0.097], L: [0.047, 0.032, 0.031], w: 0.0156, h: 0.0151, fan: -1.5, cant: 4 },
  { name: 'little', base: [-0.0445, -0.004, 0.088], L: [0.04, 0.027, 0.028], w: 0.0147, h: 0.0143, fan: -4, cant: 9 },
];
export const THUMB = { name: 'thumb', base: [0.027, -0.008, 0.034], L: [0.046, 0.038, 0.034], w: 0.0172, h: 0.0159 };
//
export const THUMB_N = [30, 34, 38];
export const ALL = [THUMB, ...FINGERS];
for (const d of ALL) {
  d.J = [0, d.L[0], d.L[0] + d.L[1], d.L[0] + d.L[1] + d.L[2]];
  d.len = d.J[3];
}

//
//
export const NC = 6 + 16 + 4 + 1 + 4;
export const fi = (i) => 6 + i * 5; //
export const CUP = 26;
//
export const TUCK = 27,
  TUCK2 = 28,
  DRAW = 29,
  SLIM = 30;
//
const GATHER = 0.4;
export const TIP = 1.0; //

export function controls(o) {
  const c = new Float64Array(NC);
  const t = o.thumb;
  c.set([t[0], t[1], t[2], t[3], t[4], t[5] || 0], 0);
  o.f.forEach((f, i) => c.set([f[0], f[1], f[2], f[3], f[4] || 0], fi(i)));
  c[CUP] = o.cup || 0;
  if (o.tuck) {
    c[TUCK] = o.tuck[0] * GATHER;
    c[TUCK2] = (o.tuck[1] ?? o.tuck[0]) * GATHER;
    c[DRAW] = (o.tuck[2] || 0) * GATHER;
    c[SLIM] = (o.tuck[3] || 0) * GATHER;
  }
  return c;
}

//
export function digitRadius(k, s) {
  const d = ALL[k],
    u = clamp(s / d.len, -0.5, 1);
  if (k === 0) {
    //
    const th = 1 - sstep(0.0, d.J[1] + 0.01, s);
    const taper = 1 - 0.13 * sstep(d.J[1], d.len, s);
    const j = 1;
    return [d.w * taper * j + 0.006 * th, d.h * taper * j + 0.004 * th];
  }
  //
  const taper = 1 - 0.12 * clamp((s - 0.005) / (d.len - 0.005)) - 0.01 * u;
  return [d.w * taper, d.h * taper * (1 - 0.07 * sstep(d.J[2] - 0.005, d.len, s))];
}

//
export function cupOf(i, cup) {
  const k = [0, 0.15, 0.55, 1][i] * cup;
  const piv = [-0.004 - 0.006 * i, -0.004, 0.022];
  const R = mm(rz(k * 16 * D2R), rx(k * 9 * D2R));
  return { R, piv };
}
export const cupPoint = (C, p) => add(C.piv, ap(C.R, sub(p, C.piv)));

const tdir = (sw, li) => {
  const a = sw * D2R,
    b = li * D2R;
  return [Math.sin(a) * Math.cos(b), -Math.sin(b), Math.cos(a) * Math.cos(b)];
};
const TN = (() => {
  const dir = tdir(THUMB_N[0], THUMB_N[1]);
  const up = rotv(perp(dir, [0.75, 0.65, -0.1]), dir, -THUMB_N[2] * D2R);
  return {
    dir,
    up,
    axisTo: (v) => {
      const c = cross(dir, v);
      return len(c) < 1e-9 ? [1, 0, 0] : norm(c);
    },
    angTo: (v) => Math.acos(clamp(dot(dir, v), -1, 1)),
  };
})();
export const thumbDir = tdir;

/*                                                                                                       */
export function chain(k, c) {
  const d = ALL[k];
  let R0,
    root,
    segs = [],
    P = [];
  if (k === 0) {
    const [sw, li, ro, f1, f2, tw] = c;
    root = d.base;
    //
    const a = sw * D2R,
      b = li * D2R;
    const dir = [Math.sin(a) * Math.cos(b), -Math.sin(b), Math.cos(a) * Math.cos(b)];
    //
    //
    let up = perp(dir, rotv(TN.up, TN.axisTo(dir), TN.angTo(dir)));
    up = rotv(up, dir, -(ro - THUMB_N[2]) * D2R);
    const R = [cross(up, dir), up, dir];
    R0 = R;
    P.push(root);
    segs.push(R);
    P.push(madd(root, R[2], d.L[0]));
    const R1 = mm(R, mm(ry(tw * D2R), rx(f1 * D2R)));
    segs.push(R1);
    P.push(madd(P[1], R1[2], d.L[1]));
    const R2 = mm(R1, rx(f2 * D2R));
    segs.push(R2);
    P.push(madd(P[2], R2[2], d.L[2]));
    return { P, R: segs, R0, bend: [0, f1 * D2R, f2 * D2R] };
  }
  const i = k - 1,
    o = fi(i),
    sp = c[o],
    f0 = c[o + 1],
    f1 = c[o + 2],
    f2 = c[o + 3],
    tw = c[o + 4];
  const C = cupOf(i, c[CUP]);
  root = cupPoint(C, d.base);
  R0 = mm(C.R, rz(-d.cant * 0.5 * D2R));
  const k0 = 1 - (c[TUCK] || 0),
    k1 = 1 - (c[TUCK2] || 0);
  if (c[DRAW]) root = madd(root, R0[2], -c[DRAW]);
  const A = mm(R0, mm(ry((sp + d.fan) * D2R), mm(rz((tw + d.cant * 0.5) * D2R), rx(f0 * D2R))));
  P.push(root);
  segs.push(A);
  P.push(madd(root, A[2], d.L[0] * k0));
  const B = mm(A, rx(f1 * D2R));
  segs.push(B);
  P.push(madd(P[1], B[2], d.L[1] * k1));
  const E = mm(B, rx(f2 * D2R));
  segs.push(E);
  P.push(madd(P[2], E[2], d.L[2] * k1));
  return { P, R: segs, R0, bend: [f0 * D2R, f1 * D2R, f2 * D2R], K: [k0, k1, k1], slim: c[SLIM] || 0 };
}

//
export const S0 = -0.04,
  DS = 0.002,
  NS = 96;
const ONE = [1, 1, 1];
function blendR(A, B, t) {
  const z = norm(mix(A[2], B[2], t)),
    y = perp(z, mix(A[1], B[1], t));
  return [cross(y, z), y, z];
}
export function spine(k, ch, out = new Float32Array(NS * 12), only = null) {
  const d = ALL[k];
  //
  const cr = ch.slim ? clamp(ch.slim / (0.15 * GATHER)) : 0;
  const win = k === 0 ? [0, 0.016, 0.014] : [lerp(0.022, 0.017, cr), lerp(0.016, 0.013, cr), lerp(0.012, 0.01, cr)];
  const Rs = [ch.R0, ...ch.R],
    K = ch.K || ONE;
  const cnt = only ? only.length : NS;
  for (let c = 0; c < cnt; c++) {
    const n = only ? only[c] : c,
      s = S0 + n * DS;
    let seg = s < 0 ? 0 : s < d.J[1] ? 1 : s < d.J[2] ? 2 : 3;
    let p, R;
    let j = -1;
    for (let q = k === 0 ? 1 : 0; q < 3; q++)
      if (Math.abs(s - d.J[q]) < win[q]) {
        j = q;
        break;
      }
    if (j >= 0) {
      const w = win[j],
        u = (s - d.J[j] + w) / (2 * w),
        A = Rs[j],
        B = Rs[j + 1],
        J = ch.P[j];
      const a = madd(J, A[2], -w * (j ? K[j - 1] : 1)),
        b = madd(J, B[2], w * K[j]);
      //
      const ang = Math.acos(clamp(dot(A[2], B[2]), -1, 1));
      const hl = w * (ang < 1e-3 ? 2 / 3 : ((4 / 3) * Math.tan(ang / 4)) / Math.tan(ang / 2));
      const c1 = madd(a, A[2], hl),
        c2 = madd(b, B[2], -hl),
        v = 1 - u;
      p = [0, 1, 2].map((q) => v * v * v * a[q] + 3 * v * v * u * c1[q] + 3 * v * u * u * c2[q] + u * u * u * b[q]);
      R = blendR(A, B, u);
    } else {
      R = Rs[seg];
      const q = Math.max(0, seg - 1);
      p = madd(ch.P[q], R[2], (s - d.J[q]) * (seg ? K[q] : 1));
    }
    const o = n * 12;
    out[o] = p[0];
    out[o + 1] = p[1];
    out[o + 2] = p[2];
    out[o + 3] = R[0][0];
    out[o + 4] = R[0][1];
    out[o + 5] = R[0][2];
    const ky = ch.slim ? 1 - ch.slim * sstep(0.0, 0.03, s) : 1;
    out[o + 6] = R[1][0] * ky;
    out[o + 7] = R[1][1] * ky;
    out[o + 8] = R[1][2] * ky;
    out[o + 9] = R[2][0];
    out[o + 10] = R[2][1];
    out[o + 11] = R[2][2];
  }
  return out;
}

//
//
//
export function makeShape(spec) {
  const s = makeShape0(spec);
  Object.defineProperty(s, 'l1spec', { value: spec });
  return s;
}
function makeShape0(spec) {
  if (spec.kind === 'plane') return { kind: 'plane', sdf: (x, y, z) => y, grad: () => [0, 1, 0] };
  if (spec.kind === 'solid') {
    //
    const L = spec.parts.map((q) =>
      q.h
        ? (x, y, z) => {
            const a = Math.abs(x - q.c[0]) - q.h[0] + q.r,
              b = Math.abs(y - q.c[1]) - q.h[1] + q.r,
              c = Math.abs(z - q.c[2]) - q.h[2] + q.r;
            return Math.hypot(Math.max(a, 0), Math.max(b, 0), Math.max(c, 0)) + Math.min(Math.max(a, b, c), 0) - q.r;
          }
        : (x, y, z) => {
            const a = Math.hypot(x - q.c[0], y - q.c[1]) - q.r,
              c = Math.abs(z - q.c[2]) - q.l;
            return Math.hypot(Math.max(a, 0), Math.max(c, 0)) + Math.min(Math.max(a, c), 0);
          },
    );
    return {
      kind: 'solid',
      a: 1,
      b: 1,
      bound: spec.bound,
      sdf: (x, y, z) => {
        let d = 1e9;
        for (const f of L) {
          const v = f(x, y, z);
          if (v < d) d = v;
        }
        return d;
      },
    };
  }
  const a = spec.size[0] / 2,
    b = spec.size[1] / 2,
    r = Math.min(spec.round ?? Math.min(a, b), a, b);
  const half = (spec.length ?? 1) / 2,
    off = spec.offset || 0;
  const ia = a - r,
    ib = b - r,
    oval = spec.kind === 'oval';
  //
  const bend = spec.bend,
    by = bend ? bend[0] : 0,
    bz = bend ? bend[1] : 0,
    flat = spec.flat ?? 0.015;
  const sag = (x) => {
    const e = Math.max(0, Math.abs(x - off) - flat);
    return e * e;
  };
  const shift = spec.shift || 0;
  const sdf = (x, y, z) => {
    let d;
    if (shift) z -= shift;
    if (bend) {
      const k = sag(x);
      y -= by * k;
      z -= bz * k;
    }
    if (oval) {
      const k0 = Math.sqrt((z * z) / (a * a) + (y * y) / (b * b)),
        k1 = Math.sqrt((z * z) / (a * a * a * a) + (y * y) / (b * b * b * b));
      d = k1 < 1e-9 ? -Math.min(a, b) : (k0 * (k0 - 1)) / k1;
    } else {
      const qz = Math.abs(z) - ia,
        qy = Math.abs(y) - ib;
      const oz = Math.max(qz, 0),
        oy = Math.max(qy, 0);
      d = Math.sqrt(oz * oz + oy * oy) + Math.min(Math.max(qz, qy), 0) - r;
    }
    const dx = Math.abs(x - off) - half;
    if (dx > 0 || d < dx) d = dx > 0 && d > 0 ? Math.hypot(dx, d) : Math.max(d, dx);
    return d;
  };
  return {
    kind: oval ? 'oval' : 'bar',
    a,
    b,
    r,
    half,
    off,
    sdf,
    ...(bend ? { bend, sag, reach: (Math.abs(by) + Math.abs(bz)) * sag(off + 0.07) } : {}),
  };
}

// Palm underside samples used to seat objects (canonical space).
export function palmUnder(x, z) {
  //
  const t = clamp((z - 0.02) / 0.08);
  const arch = -0.004 * (x / 0.04) ** 2 * t;
  const heel = 0.006 * Math.exp(-(((z - 0.035) / 0.02) ** 2)) * Math.exp(-(((x + 0.025) / 0.02) ** 2));
  const pad = 0.003 * Math.exp(-(((z - 0.088) / 0.014) ** 2));
  const hollow = 0.004 * Math.exp(-(((z - 0.062) / 0.018) ** 2)) * Math.exp(-(((x - 0.0) / 0.022) ** 2));
  return -0.0205 + arch - heel - pad + hollow;
}

export function objFrame(o, tiltDeg, rollDeg = 0, pitchDeg = 0) {
  //
  const t = tiltDeg * D2R,
    p = pitchDeg * D2R;
  const X = norm([Math.cos(t) * Math.cos(p), Math.sin(p), Math.sin(t) * Math.cos(p)]);
  let Y = perp(X, [0, 1, 0]);
  Y = rotv(Y, X, rollDeg * D2R);
  const Z = cross(X, Y);
  return { o, R: [X, Y, Z] };
}
export const toObj = (F, p) => apT(F.R, sub(p, F.o));

//
function fingerSamples(k, ch, from = 0.012) {
  const d = ALL[k],
    out = [],
    K = ch.K || ONE;
  for (let q = 0; q < 3; q++) {
    const n = 5;
    for (let m = 0; m < n; m++) {
      const u = (m + 0.5) / n,
        s = d.J[q] + u * d.L[q];
      if (s < from) continue;
      const [w, h] = digitRadius(k, s);
      const tipC = d.len - h * TIP;
      if (s > tipC) continue;
      out.push({ c: madd(ch.P[q], ch.R[q][2], u * d.L[q] * K[q]), r: h, q, w, R: ch.R[q] });
    }
    if (q === 2) {
      const h = digitRadius(k, d.len - 0.012)[1],
        tipC = d.len - h * TIP;
      out.push({ c: madd(ch.P[q], ch.R[q][2], (tipC - d.J[q]) * K[q]), r: h, q, w: h, R: ch.R[q] });
    }
  }
  return out;
}

function descend(x, cost, steps, lo, hi, iters = 40, pairs = []) {
  let best = cost(x);
  const st = steps.slice();
  const tryMove = (y) => {
    const v = cost(y);
    if (v < best - 1e-12) {
      x = y;
      best = v;
      return true;
    }
    return false;
  };
  for (let it = 0; it < iters; it++) {
    let moved = false;
    for (let i = 0; i < x.length; i++) {
      if (!st[i]) continue;
      for (const sg of [1, -1]) {
        const y = x.slice();
        y[i] = clamp(x[i] + sg * st[i], lo[i], hi[i]);
        if (y[i] !== x[i] && tryMove(y)) {
          moved = true;
          break;
        }
      }
    }
    //
    for (const [i, j, k] of pairs)
      for (const sg of [1, -1]) {
        const y = x.slice();
        y[i] = clamp(x[i] + sg * st[i], lo[i], hi[i]);
        y[j] = clamp(x[j] + sg * st[j] * k, lo[j], hi[j]);
        if (tryMove(y)) {
          moved = true;
          break;
        }
      }
    if (!moved) {
      for (let i = 0; i < st.length; i++) st[i] *= 0.5;
      if (Math.max(...st) < 0.4) break;
    }
  }
  return { x, best };
}

//
export const aroundOf = (F, p) => {
  const q = toObj(F, p);
  return (Math.atan2(q[2], q[1]) / D2R + 360) % 360;
};
const adiff = (a, b) => ((a - b + 540) % 360) - 180;
const segGap = (p1, q1, p2, q2) => {
  let m = 1e9;
  for (let i = 0; i <= 3; i++) {
    const a = mix(p1, q1, i / 3);
    for (let j = 0; j <= 3; j++) m = Math.min(m, len(sub(a, mix(p2, q2, j / 3))));
  }
  return m;
};

/*                                                                              */
var fitGrip__w;
export function fitGrip(...a) {
  return (fitGrip__w ||= __L1.cached('fitGrip', fitGrip__0, (c0, F, shape, opt) =>
    __L1.sig([
      c0,
      F,
      shape.kind,
      shape.a,
      shape.b,
      shape.sdf ? shape.sdf(0.01, 0.02, 0.003) : 0,
      shape.sdf ? shape.sdf(-0.02, 0.01, 0.02) : 0,
      opt,
    ]),
  ))(...a);
}
function fitGrip__0(c0, F, shape, opt = {}) {
  const c = Float64Array.from(c0);
  const press = opt.press ?? 0.0018,
    solid = shape.kind === 'solid',
    flat = shape.kind === 'plane' || solid;
  const dist = (p) => {
    const q = toObj(F, p);
    return shape.sdf(q[0], q[1], q[2]);
  };
  const lim0 = opt.limits || [
    [-15, 15],
    [-10, 80],
    [0, 95],
    [-5, 70],
    [-15, 15],
  ];
  const MM = 1e-6; //
  const X0 = [0, 1, 2, 3].map((i) => Array.from(c.subarray(fi(i), fi(i) + 5)));
  const X = X0.map((x) => x.slice());
  const order = [1, 2, 0, 3],
    over = norm(cross(F.R[0], [0, 1, 0]));
  if (opt.close && !flat) {
    wrapFingers(c, F, shape, { under: opt.under || palmUnder, ...opt.close });
    //
    if (opt.trigger) {
      const T = opt.trigger;
      wrapFingers(
        c,
        F,
        makeShape({
          size: [shape.a * 2 + (T.ahead ?? 0.012), shape.b * 2],
          round: shape.r,
          length: 0.3,
          shift: (T.ahead ?? 0.012) / 2,
        }),
        { under: opt.under || palmUnder, ...opt.close, ...T },
        [0],
      );
    }
  } else if (opt.hold)
    for (let i = 0; i < 4; i++) {
      //
      const o = fi(i),
        [lo, hi] = Array.isArray(opt.hold) ? opt.hold : [-12, 24];
      const gap = (a) => {
        c[o + 1] = a;
        let g = 1;
        for (const s of fingerSamples(i + 1, chain(i + 1, c), 0.03)) g = Math.min(g, dist(s.c) - s.r + press);
        return g;
      };
      let a = lo,
        b = hi;
      for (let it = 0; it < 14; it++) {
        const m = (a + b) / 2;
        if (gap(m) > 0) a = m;
        else b = m;
      }
      c[o + 1] = (a + b) / 2;
    }
  else
    for (let pass = 0; pass < 2; pass++)
      for (const i of order) {
        const o = fi(i),
          x0 = X0[i];
        const lim = lim0.map((l, j) => (j === 0 ? [x0[0] - 3, x0[0] + 3] : j === 4 ? [x0[4] - 6, x0[4] + 6] : l));
        const wt = opt.weight?.[i] ?? 1,
          pw = opt.prior?.[i] ?? 1;
        const segW = opt.segW || [0.6, 1, 1];
        const nb = [i - 1, i + 1].filter((j) => j >= 0 && j < 4 && (pass > 0 || order.indexOf(j) < order.indexOf(i)));
        const nbC = nb.map((j) => chain(j + 1, c));
        const wrap = opt.wrap?.[i] ?? opt.wrap;
        const cost = (x) => {
          c.set(x, o);
          const ch = chain(i + 1, c),
            S = fingerSamples(i + 1, ch, 0.016);
          let e = 0;
          const mn = [1, 1, 1];
          for (const s of S) {
            const g = dist(s.c) - s.r + press;
            if (g < mn[s.q]) mn[s.q] = g;
            if (g < 0) e += ((s.q === 0 ? 1.5 : 6) * g * g) / MM + (g < -0.006 ? 400 + 60 * (-g - 0.006) * 1000 : 0);
          }
          //
          if (!flat && !opt.loose) {
            const q1 = dot(sub(ch.P[1], F.o), over);
            if (q1 < 0) e += 2000 + 4 * (q1 * 1000) ** 2;
          }
          for (let q = 0; q < 3; q++)
            if (mn[q] < 1 && mn[q] > 0) {
              const g = mn[q] * 1000;
              e += wt * segW[q] * (g < 8 ? g * g : 64 + (opt.far ?? 16) * (g - 8));
            }
          for (let j = 0; j < 5; j++) e += pw * (j === 0 || j === 4 ? 0.5 : 0.06) * (x[j] - x0[j]) ** 2;
          e += 0.05 * (x[3] - 0.68 * x[2]) ** 2;
          //
          if (opt.knuckle) {
            const k = Math.max(0, opt.knuckle - x[1]),
              m = Math.max(0, (opt.curl ?? 45) - x[2]);
            e += 1.2 * k * k + 0.8 * m * m;
          }
          if (typeof wrap === 'number' && !flat) e += (opt.wrapW ?? 0.04) * wt * adiff(aroundOf(F, ch.P[3]), wrap) ** 2;
          nb.forEach((j, m) => {
            const together = opt.together?.[i] ?? 1,
              tw = Math.min(together, opt.together?.[j] ?? 1);
            for (let q = 1; q < 4; q++) e += 0.06 * tw * (x[q] - x0[q] - (X[j][q] - X0[j][q])) ** 2;
            const want = (FINGERS[i].w + FINGERS[j].w) * 0.9;
            for (let q = 1; q < 3; q++) {
              const g = (segGap(ch.P[q], ch.P[q + 1], nbC[m].P[q], nbC[m].P[q + 1]) - want) * 1000;
              if (g < 0) e += 2 * g * g;
            }
          });
          return e;
        };
        const lo = lim.map((l) => l[0]),
          hi = lim.map((l) => l[1]),
          pairs = [
            [1, 2, -1],
            [2, 3, 0.7],
            [1, 2, 1],
          ];
        let best = null;
        const starts = pass
          ? [[0, 0]]
          : [
              [0, 0],
              [-15, 15],
              [12, -10],
              [-8, -15],
              [5, 20],
              [-35, 20],
              ...(solid
                ? [
                    [25, 20],
                    [-30, -20],
                    [30, -10],
                  ]
                : []),
            ];
        for (const [da, db] of starts) {
          const st = X[i].slice();
          st[1] += da;
          st[2] += db;
          st[3] += db * 0.6;
          const r = descend(
            st.map((v, j) => clamp(v, lo[j], hi[j])),
            cost,
            pass ? [1.5, 4, 4, 4, 1.5] : [3, 8, 8, 8, 3],
            lo,
            hi,
            40,
            pairs,
          );
          if (!best || r.best < best.best) best = r;
        }
        X[i] = best.x;
        c.set(best.x, o);
      }
  const chains = [0, 1, 2, 3].map((i) => chain(i + 1, c));
  //
  const t0 = Array.from(c.subarray(0, 6));
  const tl = opt.thumbLimits || [
    [THUMB_N[0] - 32, THUMB_N[0] + 18],
    [THUMB_N[1] - 22, THUMB_N[1] + 28],
    [THUMB_N[2] - 20, THUMB_N[2] + 30],
    [-10, 65],
    [-10, 75],
    [-35, 35],
  ];
  const others = chains.slice(0, 2).flatMap((ch, i) => fingerSamples(i + 1, ch));
  const tw = opt.thumbWeight ?? 1,
    tp = opt.thumbPrior ?? 1,
    goal = opt.thumbAt;
  const tcost = (x) => {
    c.set(x, 0);
    const ch = chain(0, c),
      S = fingerSamples(0, ch, THUMB.J[1] * (flat ? 0.3 : 0.55));
    let e = 0;
    const mn = [1, 1, 1];
    for (const s of S) {
      const g = dist(s.c) - s.r + press;
      if (g < mn[s.q]) mn[s.q] = g;
      if (g < 0) e += ((s.q === 0 ? (flat ? 3 : (opt.root ?? 0.5)) : 4) * g * g) / MM;
      if (s.q > 0) {
        let h = 0;
        for (const f of others) h = Math.min(h, (len(sub(s.c, f.c)) - (s.r + f.r) * 0.9) * 1000);
        e += 1.5 * h * h;
      }
      if (s.q > 0 && !flat) {
        //
        const q = toObj(F, s.c),
          to = norm(ap(F.R, [0, -q[1], -q[2]]));
        e += 1.5 * tw * (1 + dot(s.R[1], to)) ** 2;
      }
    }
    for (let q = 1; q < 3; q++)
      if (mn[q] > 0) {
        const g = mn[q] * 1000;
        e += tw * (q === 2 ? 3 : 1.5) * (g < 10 ? g * g : 100 + (opt.far ?? 20) * (g - 10));
      }
    const k = [0.05, 0.05, 0.06, 0.03, 0.03, 0.04];
    for (let j = 0; j < 6; j++) e += tp * k[j] * (x[j] - t0[j]) ** 2;
    if (opt.thumbKeep && !flat) {
      //
      const K = opt.thumbKeep;
      for (const s of S)
        if (s.q > 0) {
          const q = toObj(F, s.c),
            out = (q[0] - K.along) * 1000,
            far = (Math.hypot(q[1], q[2]) - K.far) * 1000;
          if (out > 0) e += 0.8 * out * out;
          if (far > 0) e += 0.6 * far * far;
        }
    }
    if (goal && !flat) {
      const tip = madd(ch.P[2], ch.R[2][2], THUMB.L[2] * 0.6);
      if (goal.ang != null) e += (goal.w ?? 0.05) * adiff(aroundOf(F, tip), goal.ang) ** 2;
      if (goal.along != null) {
        const da = (toObj(F, tip)[0] - goal.along) * 1000;
        e += (goal.aw ?? 0.1) * da * da + (da < -0.015 * 1000 ? 0.6 * (da + 15) ** 2 : 0);
      }
    }
    return e;
  };
  let best = null;
  const lo = tl.map((l) => l[0]),
    hi = tl.map((l) => l[1]);
  for (const [da, db, dc] of [
    [0, 0, 0],
    [-12, 10, 0],
    [8, -8, 0],
    [-10, -8, -15],
    [0, 12, 15],
    [-15, 15, -20],
    [5, 5, -20],
  ]) {
    const st = t0.slice();
    st[0] += da;
    st[1] += db;
    st[5] += dc;
    const r = descend(
      st.map((v, j) => clamp(v, lo[j], hi[j])),
      tcost,
      [6, 6, 6, 8, 8, 8],
      lo,
      hi,
      40,
      [
        [0, 5, -1],
        [1, 3, -1],
      ],
    );
    if (!best || r.best < best.best) best = r;
  }
  c.set(best.x, 0);
  return c;
}

/* 
                                                                                                                      
                                                                                                 
 */
export function restOn(F, shape, under, { max = 0.03, turn = 15, pivot = [0, -0.025, 0.075], press = 0.002 } = {}) {
  const pts = [];
  for (let x = -0.045; x <= 0.0451; x += 0.01125)
    for (let z = 0.03; z <= 0.106; z += 0.012) pts.push([x, under(x, z), z]);
  //
  const keep = [
    ...FINGERS.flatMap((d) =>
      [0.005, 0.025, 0.045].map((s) => [madd(d.base, [0, -0.1, 1], s), d.h * (s > 0.03 ? 0.8 : 1)]),
    ),
    [madd(THUMB.base, tdir(...THUMB_N), 0.025), 0.018],
    [madd(THUMB.base, tdir(...THUMB_N), 0.045), 0.014],
  ];
  const place = (x) => {
    //
    const Rh = mm(ry(x[5] * D2R), mm(rx(x[3] * D2R), rz(x[4] * D2R))),
      Ri = tr(Rh),
      th = add(sub(pivot, ap(Rh, pivot)), [x[0], x[1], x[2]]);
    return { o: ap(Ri, sub(F.o, th)), R: mm(Ri, F.R) };
  };
  const cost = (x) => {
    const m = Math.hypot(x[0], x[1], x[2]);
    if (m > max) return 1e9;
    const G = place(x),
      d = (p) => {
        const q = toObj(G, p);
        return shape.sdf(q[0], q[1], q[2]);
      };
    let e = 0,
      near = 1,
      touch = 0;
    for (const p of pts) {
      const g = (d(p) + press) * 1000;
      near = Math.min(near, g);
      if (g < 0) e += 3 * g * g;
      touch += Math.exp(-Math.max(g, 0) / 8);
    }
    for (const [p, r] of keep) {
      const g = (d(p) - r + press) * 1000;
      if (g < 0) e += 4 * g * g;
    }
    if (near > 0) e += 2 * near * near;
    return e - 12 * touch + 0.1 * (m * 1000) ** 2 + 0.2 * (x[3] ** 2 + x[4] ** 2 + x[5] ** 2);
  };
  let best = null;
  const S = [
    [0, 0, 0, 0, 0, 0],
    [0, max * 0.6, 0, 0, 0, 0],
    [0, 0, -max * 0.6, 0, 0, 0],
    [max * 0.6, 0, 0, 0, 0, 0],
    [-max * 0.6, 0, 0, 0, 0, 0],
  ];
  for (const i of [3, 4, 5])
    for (const sg of [1, -1]) {
      const s = [0, max * 0.3, -max * 0.3, 0, 0, 0];
      s[i] = sg * turn * 0.7;
      S.push(s);
    }
  for (const s of S) {
    let x = s,
      c = cost(x);
    for (let k = 1; k > 0.1; k *= 0.5)
      for (let it = 0; it < 12; it++) {
        let moved = false;
        for (let i = 0; i < 6; i++)
          for (const sg of [1, -1]) {
            const y = x.slice();
            y[i] += sg * k * (i < 3 ? 0.008 : 8);
            if (i >= 3) y[i] = clamp(y[i], -turn, turn);
            const v = cost(y);
            if (v < c - 1e-9) {
              x = y;
              c = v;
              moved = true;
              break;
            }
          }
        if (!moved) break;
      }
    if (!best || c < best.c) best = { x, c };
  }
  return place(best.x);
}

/*                                                                    */
export function seat(F, shape, press = 0.002, under = palmUnder, cup = 0) {
  const pts = [],
    C = [0, 1, 2, 3].map((i) => cupOf(i, cup));
  for (let x = -0.045; x <= 0.0451; x += 0.006)
    for (let z = 0.03; z <= 0.106; z += 0.004) {
      const p = [x, under(x, z), z];
      if (!cup) {
        pts.push(p);
        continue;
      }
      const u = clamp((FINGERS[0].base[0] - x) / 0.0303, 0, 3),
        i = Math.min(2, Math.floor(u));
      pts.push(mix(p, mix(cupPoint(C[i], p), cupPoint(C[i + 1], p), u - i), sstep(0.03, 0.075, z)));
    }
  const gap = (o) => {
    let g = 1;
    const G = { o, R: F.R };
    for (const p of pts) {
      const q = toObj(G, p);
      g = Math.min(g, shape.sdf(q[0], q[1], q[2]));
    }
    return g;
  };
  let lo = -0.15,
    hi = 0.05;
  for (let i = 0; i < 30; i++) {
    const m = (lo + hi) / 2;
    if (gap(madd(F.o, F.R[1], m)) > -press) lo = m;
    else hi = m;
  }
  return { o: madd(F.o, F.R[1], lo), R: F.R };
}

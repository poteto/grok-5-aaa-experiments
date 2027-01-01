//
//
import {
  add,
  sub,
  mul,
  mad,
  dot,
  cross,
  len,
  norm,
  mix,
  lerp,
  clamp,
  smooth,
  qrot,
  qmul,
  qaxis,
  qslerp,
  qfromto,
  qbasis,
  reject,
  xf,
} from './math.js';
import { setF } from './soft.js';
import { curve } from './mesh.js';
import { GRIP } from './rig.js';

export const RAIL_R = 0.017;
//
const FING = [
  { x: 0.0375, y: -0.098, L: [0.046, 0.03, 0.026], r: 0.0128, sp: 0.1 },
  { x: 0.0125, y: -0.103, L: [0.05, 0.033, 0.027], r: 0.013, sp: 0.03 },
  { x: -0.0125, y: -0.099, L: [0.047, 0.031, 0.026], r: 0.0125, sp: -0.04 },
  { x: -0.0365, y: -0.09, L: [0.039, 0.026, 0.024], r: 0.0115, sp: -0.12 },
];

//
const HOLD = [
  [1.05, 1.15, 0.81],
  [1.15, 1.25, 0.88],
  [1.05, 1.2, 0.84],
  [0.75, 1.0, 0.7],
];
/*                                                               */
function fingerChain(f, th, grip, spread) {
  //
  const base = [f.x * th, f.y, 0.002];
  const g = clamp(grip, 0, 1.3);
  const open = smooth(0.3, 0, g);
  const sp = f.sp * (0.5 + open * 0.8 + spread) * (1 - 0.8 * smooth(0.4, 1, g)) * th;
  let q = qmul(qaxis([0, 0, 1], sp), qaxis([0, 1, 0], -f.sp * 1.0 * th));
  //
  const k = FING.indexOf(f);
  const relax = [0.38 + k * 0.08, 0.55 + k * 0.06, 0.35];
  const flat = [0.18, 0.25, 0.15];
  const hold = HOLD[k];
  const pts = [base],
    qs = [];
  let p = base;
  for (let j = 0; j < 3; j++) {
    let a =
      g < 0.3
        ? lerp(flat[j], relax[j], g / 0.3)
        : lerp(relax[j], hold[j], Math.min(1, (g - 0.3) / 0.7)) + Math.max(0, g - 1) * 0.6;
    q = qmul(q, qaxis([1, 0, 0], a));
    qs.push(q);
    p = add(p, qrot(q, [0, -f.L[j], 0]));
    pts.push(p);
  }
  return { pts, qs, L: f.L };
}
function thumbChain(th, grip) {
  const g = clamp(grip, 0, 1.2);
  const L = [0.045, 0.036, 0.03];
  const base = [0.03 * th, -0.03, -0.008];
  //
  const D = (a, b, c) => {
    const v = g < 0.3 ? mix(a, b, g / 0.3) : mix(b, c, Math.min(1, (g - 0.3) / 0.7));
    return norm([v[0] * th, v[1], v[2]]);
  };
  const d0 = D([0.7, -0.65, -0.3], [0.55, -0.75, -0.38], [0.5, -0.5, -0.7]);
  const d1 = D([0.45, -0.82, -0.35], [0.25, -0.85, -0.46], [-0.05, -0.6, -0.8]);
  const d2 = D([0.35, -0.88, -0.32], [0.05, -0.85, -0.52], [-0.5, -0.85, -0.1]);
  const back = norm([0.8 * th, 0.1, 0.6]);
  const pts = [base],
    qs = [];
  let p = base,
    bk = back;
  [d0, d1, d2].forEach((d, j) => {
    const Y = mul(d, -1),
      Z = norm(reject(bk, Y));
    bk = Z;
    qs.push(qbasis(cross(Y, Z), Y, Z));
    p = mad(p, d, L[j]);
    pts.push(p);
  });
  return { pts, qs, L };
}
function along(C, s, F) {
  let j = 0,
    t = s;
  while (j < 2 && t > C.L[j]) {
    t -= C.L[j];
    j++;
  }
  const w = 0.014;
  let q = C.qs[j],
    c;
  const d = norm(sub(C.pts[j + 1], C.pts[j]));
  c = mad(C.pts[j], d, t);
  if (j > 0 && t < w) q = qslerp(C.qs[j - 1], C.qs[j], 0.5 + (0.5 * t) / w);
  else if (j < 2 && t > C.L[j] - w) q = qslerp(C.qs[j], C.qs[j + 1], (0.5 * (t - (C.L[j] - w))) / w);
  setF(F, q, c);
  return j;
}

export function addGlove(soft, side, lod) {
  const sg = side ? -1 : 1,
    th = -sg,
    N = side ? 'R' : 'L';
  const n = (k, m = 6) => Math.max(m, Math.round(k * lod));
  const toW = (H, F) => {
    F.c = xf(H, F.c);
    F.x = qrot(H.q, F.x);
    F.y = qrot(H.q, F.y);
    F.z = qrot(H.q, F.z);
  };
  //
  const press = (pose, O, o0, F, st) => {
    const A = pose.arm[side];
    const g = smooth(0.6, 0.95, A.grip);
    if (g <= 0) return;
    const H = pose.B['hand' + N],
      c = xf(H, GRIP),
      ax = qrot(H.q, [1, 0, 0]);
    for (let i = 0; i <= st.cols; i++) {
      const o = o0 + i * 3;
      let v = [O[o] - c[0], O[o + 1] - c[1], O[o + 2] - c[2]];
      const r = reject(v, ax),
        l = len(r);
      if (l < RAIL_R && l > 1e-5) {
        const k = ((RAIL_R - l) / l) * g;
        O[o] += r[0] * k;
        O[o + 1] += r[1] * k;
        O[o + 2] += r[2] * k;
      }
    }
  };
  //
  const PALM = [
    [-0.085, 0.063, 0.06, 0],
    [-0.05, 0.058, 0.052, 0],
    [-0.01, 0.05, 0.043, 0],
    [0.02, 0.049, 0.034, -0.002],
    [0.05, 0.052, 0.026, 0.0],
    [0.08, 0.053, 0.021, 0.002],
    [0.098, 0.051, 0.017, 0.003],
    [0.108, 0.042, 0.011, 0.002],
    [0.113, 0.0, 0.0, 0.001],
  ];
  soft.tube({
    rows: n(36, 12),
    cols: n(32, 10),
    s0: -0.085,
    s1: 0.113,
    circ: 0.3,
    pitch: 0.016,
    seed: 11 + side,
    rest: 0.0008,
    depth: 0.003,
    swell: 0.0005,
    creaseAO: 0.15,
    finish: (s) => (s > 0.012 && s < 0.03 ? 'webGrey' : 'glove'),
    radius: (s, a, cx, cz) => {
      const [rx, rz, oz] = curve(PALM, s);
      const e = lerp(1, 0.8, smooth(0.0, 0.05, s));
      const k = Math.hypot(Math.sign(cx) * Math.abs(cx) ** e, Math.sign(cz) * Math.abs(cz) ** e);
      return [Math.max(0, rx) * k, Math.max(0, rz) * k, 0, oz];
    },
    lift: (s, a, cx, cz) =>
      (s > 0.012 && s < 0.03 ? 0.002 : 0) +
      (s < -0.078 ? -0.004 : 0) +
      (cz < -0.3 && s > 0.04 && s < 0.065 ? 0.002 : 0),
    grime: (s, a) => smooth(0.03, 0.1, s) * 0.5,
    ao: (s, a, cx, cz) => (s > 0.09 ? 0.8 : 1),
    prep: (pose) => ({ H: pose.B['hand' + N], C: pose.B['cuff' + N], A: pose.arm[side], cols: n(32, 10) }),
    frame: (pose, s, F, st) => {
      const { H, C, A } = st;
      const t = smooth(-0.07, 0.03, s);
      const q = qslerp(C.q, H.q, t);
      setF(F, q, add(H.p, qrot(q, [0, -s, 0])));
      F.amp = s < 0.01 ? 1.6 : s < 0.03 ? 0.2 : 0.7;
      F.comp = 0.3 * (1 - Math.abs(t - 0.5) * 2);
      F.dir = [0, -1];
      if (s > 0.09) F.amp = 0;
    },
    post: press,
  });
  const digit = (get, L, r, seed, isThumb) => {
    const T = L[0] + L[1] + L[2],
      cols = n(16, 6);
    soft.tube({
      rows: n(28, 10),
      cols,
      s0: isThumb ? -0.01 : -0.015,
      s1: T + r * 0.6,
      circ: 0.08,
      pitch: 0.009,
      seed,
      rest: 0.0003,
      depth: 0.0016,
      creaseAO: 0.15,
      swell: 0.0002,
      finish: (s) => (s > L[0] + L[1] + L[2] * 0.25 ? 'tip' : 'finger'),
      radius: (s, a, cx, cz) => {
        let k = 1 - 0.12 * (s / T);
        if (isThumb) k *= 1 + 0.55 * (1 - smooth(0, L[0] * 1.1, s));
        //
        k *= 1 + 0.07 * Math.exp(-(((s - L[0]) / 0.007) ** 2)) + 0.05 * Math.exp(-(((s - L[0] - L[1]) / 0.006) ** 2));
        const tip = s - (T - r * 0.4);
        if (tip > 0) k *= Math.sqrt(Math.max(0, 1 - (tip / r) ** 2));
        return [r * k * 1.0, r * k * 0.95];
      },
      grime: (s) => 0.3 * smooth(0.02, T, s),
      ao: (s, a, cx, cz) => lerp(0.65, 1, smooth(-0.005, 0.03, s)) * (0.85 + 0.15 * Math.abs(cz)),
      prep: (pose) => ({ H: pose.B['hand' + N], C: get(pose.arm[side]), g: pose.arm[side].grip, cols }),
      frame: (pose, s, F, st) => {
        along(st.C, s, F);
        toW(st.H, F);
        const near = Math.max(
          Math.exp(-(((s - L[0]) / 0.012) ** 2)),
          Math.exp(-(((s - L[0] - L[1]) / 0.01) ** 2)),
          0.6 * Math.exp(-((s / 0.012) ** 2)),
        );
        F.comp = near * (0.3 + st.g);
        F.dir = [0, -1];
        F.amp = s > T - r ? 0 : 1;
      },
      post: press,
    });
  };
  FING.forEach((f, i) => digit((A) => fingerChain(f, th, A.grip, A.spread || 0), f.L, f.r, 20 + i + side * 7));
  digit((A) => thumbChain(th, A.grip), [0.045, 0.036, 0.03], 0.0145, 40 + side, true);
}

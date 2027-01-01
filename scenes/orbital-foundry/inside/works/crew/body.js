import { BIND } from './skel.js';
import { Surf } from './surf.js';
import { Geo } from './geo.js';
import { AX, LEN, TW, HB, SIDES, HINGES, FORE_TW, BI, NB as NBONE } from './rig.js';
import { Shapes } from './skin.js';
import { sample, CHANNELS, RAD, UV_STEP, soft } from './folds.js';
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
  perp,
  clamp,
  lerp,
  smooth,
  gauss,
  TAU,
  table,
  noise,
  hash,
  qrot,
  qslerp,
  QI,
} from './util.js';

const REG = 0,
  AL = 1,
  CA = 2,
  SA = 3,
  BL = 4,
  SD = 5;
export const TORSO = 0,
  ARM = 1,
  LEG = 2;
export const HEM = 0.965,
  BAND = 0.075;

const TORSO_T = table([
  [0.84, 0.15, 0.09, 0.105, -0.005, 2.2],
  [0.9, 0.18, 0.112, 0.134, -0.008, 2.3],
  [0.96, 0.182, 0.118, 0.136, -0.006, 2.3],
  [1.04, 0.178, 0.124, 0.128, 0.0, 2.3],
  [1.13, 0.176, 0.134, 0.126, 0.004, 2.3],
  [1.22, 0.18, 0.142, 0.13, 0.004, 2.35],
  [1.31, 0.19, 0.15, 0.138, 0.002, 2.4],
  [1.38, 0.198, 0.148, 0.14, -0.004, 2.5],
  [1.44, 0.205, 0.134, 0.134, -0.012, 2.7],
  [1.49, 0.2, 0.112, 0.116, -0.018, 2.6],
  [1.525, 0.162, 0.096, 0.1, -0.02, 2.3],
  [1.55, 0.092, 0.088, 0.088, -0.018, 2.0],
  [1.6, 0.082, 0.082, 0.082, -0.012, 2.0],
]);
const spow = (v, e) => Math.sign(v) * Math.pow(Math.abs(v), 2 / e);
/*                                                          */
export const jacket = (y) =>
  y < HEM - 1e-4
    ? -0.007 * smooth(HEM - 0.08, HEM, y)
    : 0.012 + 0.004 * (1 - smooth(HEM + BAND - 0.004, HEM + BAND + 0.004, y)) - 0.011 * smooth(1.3, 1.42, y);
/*                                                                                                                                 */
export function torsoAt(th, y, out = 0) {
  return torsoRaw(
    th,
    y,
    out + (y < HEM ? lerp(jacket(y), 0.016, smooth(HEM - 0.06, HEM, y)) : jacket(Math.max(y, HEM))),
    true,
  );
}
export function torsoRaw(th, y, out = 0, bare = false) {
  const [w, f, b, zc, e] = TORSO_T(y),
    s = Math.sin(th),
    c = Math.cos(th);
  const k = lerp(b, f, smooth(-0.3, 0.3, c));
  if (!bare) out += jacket(y);
  const x = spow(s, e) * (w + out),
    z = spow(c, e) * (k + out);
  return [x, y, zc + z];
}

const ARM_T = table([
  [-0.02, 0.074, 0.076, 0.004],
  [0.06, 0.074, 0.074, 0.003],
  [0.12, 0.071, 0.071, 0.001],
  [0.2, 0.068, 0.068, 0.0],
  [0.3, 0.065, 0.065, 0.0],
  [0.37, 0.064, 0.063, 0.001],
  [0.44, 0.06, 0.059, 0.0],
  [0.49, 0.053, 0.052, 0.0],
  [0.53, 0.048, 0.047, 0.0],
  [0.565, 0.046, 0.045, 0.0],
]);

const LEG_T = table([
  [0.0, 0.096, 0.118, -0.005, -0.004],
  [0.1, 0.094, 0.112, 0.0, 0.002],
  [0.2, 0.093, 0.104, 0.004, 0.01],
  [0.3, 0.09, 0.095, 0.004, 0.01],
  [0.38, 0.085, 0.089, 0.004, 0.004],
  [0.43, 0.084, 0.088, 0.004, 0.003],
  [0.5, 0.082, 0.085, 0.0, 0.003],
  [0.58, 0.079, 0.082, -0.004, 0.003],
  [0.66, 0.07, 0.073, -0.004, 0.002],
  [0.76, 0.062, 0.065, -0.002, 0.0],
  [0.86, 0.06, 0.063, 0.0, 0.0],
]);
export const limbR = (kind, a) => (kind === 'arm' ? ARM_T(a)[0] : LEG_T(a)[1]);
export function limbFrame(kind, s) {
  const sg = s === 'L' ? 1 : -1;
  if (kind === 'arm') {
    const o = BIND['arm' + s],
      d = AX['arm' + s],
      f = [0, 0, 1],
      u = norm(cross(f, d)).map((v) => v * sg);
    return { o, d, f, u, sg, l1: LEN.arm, l2: LEN.fore, at: (a) => mad(o, d, a) };
  }
  const o = BIND['thigh' + s],
    k = BIND['shin' + s],
    l1 = LEN.thigh,
    l2 = LEN.shin;
  const d1 = AX['thigh' + s],
    d2 = AX['shin' + s];
  return {
    o,
    d: d1,
    d2,
    f: [0, 0, 1],
    u: [sg, 0, 0],
    sg,
    l1,
    l2,
    at: (a) => {
      const p1 = mad(o, d1, a),
        p2 = mad(k, d2, a - l1);
      return mix(p1, p2, smooth(l1 - 0.05, l1 + 0.05, a));
    },
  };
}
/*                                                                    */
export function limbAt(F, kind, a, th, out = 0) {
  const c = Math.cos(th),
    s = Math.sin(th),
    C = F.at(a);
  if (kind === 'arm') {
    const [rf, ru, ou] = ARM_T(a);
    return mad(mad(C, F.f, c * (rf + out)), F.u, s * (ru + out) + ou);
  }
  const [rx, rz, oz, ox] = LEG_T(a);
  return [C[0] + F.sg * (s * (rx + out) + ox), C[1], C[2] + c * (rz + out) + oz];
}

const chain = (bones, f) => {
  const x = clamp(f) * (bones.length - 1),
    i = Math.min(bones.length - 2, Math.floor(x)),
    t = x - i;
  return [
    [bones[i], 1 - t],
    [bones[i + 1], t],
  ];
};
const blend = (A, B, t) =>
  t <= 0 ? A : t >= 1 ? B : [...A.map(([b, w]) => [b, w * (1 - t)]), ...B.map(([b, w]) => [b, w * t])];
const SPINE = ['pelvis', 'waist', 'spine', 'mid', 'chest'];
const tw = (n, s) => Array.from({ length: TW }, (_, k) => `${n}${s}${k}`);
const hb = (n, s) => Array.from({ length: HB }, (_, k) => `${n}${s}${k}`);
const CH = {};
for (const [s] of SIDES)
  CH[s] = {
    sh: ['clav' + s, 'sh2' + s, 'sh' + s, 'sh3' + s, `arm${s}0`],
    hp: ['pelvis', 'hip2' + s, 'hip' + s, 'hip3' + s, `thigh${s}0`],
    arm: tw('arm', s),
    fore: tw('fore', s),
    thigh: tw('thigh', s),
    shin: tw('shin', s),
    el: [`arm${s}${TW - 1}`, ...hb('el', s), `fore${s}0`],
    kn: [`thigh${s}${TW - 1}`, ...hb('kn', s), `shin${s}0`],
  };

export const ARM_TW = [0.08, LEN.arm - 0.11],
  FORE_TW0 = [LEN.arm + 0.05, LEN.arm + LEN.fore - 0.03];
export const THIGH_TW = [0.17, LEN.thigh - 0.16],
  SHIN_TW0 = [LEN.thigh + 0.08, LEN.thigh + LEN.shin - 0.08];
const span = (r, a) => clamp((a - r[0]) / (r[1] - r[0]));
/*                                                                     */
function hipShare(x, y, z) {
  const front = smooth(-0.06, 0.08, z);
  const top = lerp(1.03, 0.99, front),
    bot = lerp(0.76, 0.83, front);
  let h = smooth(top, bot, y);
  h *= lerp(0.25, 1, smooth(0.0, 0.07, x));
  h = lerp(h, smooth(top, bot, y), smooth(0.86, 0.76, y));
  return h;
}
function shShare(p) {
  const d = len(sub(p, [0.2, 1.43, -0.012]));
  return 0.4 * smooth(0.17, 0.08, d) * smooth(0.1, 0.17, p[0]);
}
function spineW(p) {
  const [x, y] = p,
    s = x >= 0 ? 'L' : 'R',
    ax = Math.abs(x);
  let w = chain(SPINE, (y - 1.03) / 0.3);
  if (y > 1.53)
    w = blend(
      w,
      [
        ['neck', 0.6],
        ['head', 0.4],
      ],
      smooth(1.535, 1.6, y),
    );
  const cw = smooth(0.06, 0.17, ax) * smooth(1.3, 1.44, y);
  if (cw > 0) w = blend(w, [['clav' + s, 1]], cw * 0.9);
  return w;
}
export function torsoW(p) {
  const [x, y, z] = p,
    s = x >= 0 ? 'L' : 'R',
    q = [Math.abs(x), y, z];
  let w = spineW(p);
  const sh = shShare(q);
  if (sh > 0)
    w = blend(w, chain(CH[s].sh, sh), smooth(0.2, 0.1, len(sub(q, [0.2, 1.43, -0.012]))) * smooth(0.08, 0.16, q[0]));
  const h = hipShare(q[0], y, z);
  if (h > 0) w = blend(w, chain(CH[s].hp, h), 1);
  return w;
}
export function armW(s, a) {
  const C = CH[s],
    L1 = LEN.arm,
    E = L1 + LEN.fore,
    wdt = 0.08;
  if (a < 0.1)
    return blend(
      chain(C.sh, lerp(0.4, 1, smooth(-0.035, 0.085, a))),
      chain(C.arm, span(ARM_TW, a)),
      smooth(0.07, 0.1, a),
    );
  if (a < L1 - wdt) return chain(C.arm, span(ARM_TW, a));
  if (a < L1 + wdt) return chain(C.el, (a - L1 + wdt) / (2 * wdt));
  if (a < E - 0.03) return chain(C.fore, span(FORE_TW0, a));
  return blend([[C.fore[TW - 1], 1]], [['wr' + s, 1]], smooth(E - 0.03, E + 0.01, a) * 0.6);
}
export function legW(s, a) {
  const C = CH[s],
    L1 = LEN.thigh,
    E = L1 + LEN.shin,
    wdt = 0.1;
  if (a < 0.17) return chain(C.hp, smooth(-0.05, 0.17, a));
  if (a < L1 - wdt) return chain(C.thigh, span(THIGH_TW, a));
  if (a < L1 + wdt) return chain(C.kn, (a - L1 + wdt) / (2 * wdt));
  if (a < E - 0.08) return chain(C.shin, span(SHIN_TW0, a));
  return blend(
    blend([[C.shin[TW - 1], 1]], [['an' + s, 1]], smooth(E - 0.08, E, a)),
    [['foot' + s, 1]],
    smooth(E - 0.01, E + 0.06, a),
  );
}

function stations(a0, a1, step, dense, at, span) {
  const o = [a0];
  let a = a0;
  while (a < a1 - 1e-6) {
    const k = smooth(span * 1.6, span, Math.abs(a - at));
    a = Math.min(a1, a + lerp(step, dense, k));
    if (a1 - a < dense * 0.5) a = a1;
    o.push(a);
  }
  return o;
}
export function buildBody(lod = 0) {
  const Q = lod ? 0.5 : 1;
  const NC = lod ? 32 : 64,
    S = new Surf(6);
  const y0 = 0.9,
    y1 = 1.6,
    rows = [];
  const nHole = lod ? 6 : 10,
    nUp = lod ? 4 : 7;
  const yh0 = 1.345,
    yh1 = 1.515;
  const nB = lod ? 2 : 3;
  for (let j = 0; j < nB; j++) rows.push(lerp(y0, HEM - 0.02, j / nB));
  rows.push(
    HEM - 0.02,
    HEM - 0.004,
    HEM,
    HEM + 0.005,
    HEM + BAND * 0.35,
    HEM + BAND * 0.7,
    HEM + BAND - 0.004,
    HEM + BAND + 0.004,
  );
  const nM = lod ? 8 : 26;
  for (let j = 1; j < nM; j++) rows.push(lerp(HEM + BAND + 0.004, yh0, j / nM));
  const nLow = rows.length;
  for (let j = 0; j < nHole; j++) rows.push(lerp(yh0, yh1, j / nHole));
  for (let j = 0; j <= nUp; j++) rows.push(lerp(yh1, y1, j / nUp));
  const hw = lod ? 4 : 8;
  const G = rows.map((y, j) =>
    Array.from({ length: NC }, (_, i) => {
      const th = (i / NC) * TAU;
      let p = torsoRaw(th, y);
      const low = smooth(HEM - 0.01, y0, y);
      p[1] -= low * 0.03 * Math.pow(Math.abs(Math.cos(th)), 2);
      return S.v(p, [TORSO, y, Math.cos(th), Math.sin(th), 0, Math.sign(p[0])]);
    }),
  );
  const inHole = (i, j) =>
    j >= nLow && j < nLow + nHole && [NC / 4, (NC * 3) / 4].some((c) => i >= c - hw && i < c + hw);
  for (let j = 0; j < rows.length - 1; j++)
    for (let i = 0; i < NC; i++)
      if (!inHole(i, j))
        S.quad(G[j][i], G[j][(i + 1) % NC], G[j + 1][(i + 1) % NC], G[j + 1][i], 0, TORSO, (i + j) & 1);
  const cap = S.v([0, y1 + 0.01, -0.012], [TORSO, y1, 1, 0, 0, 0]);
  for (let i = 0; i < NC; i++) S.tri(G[rows.length - 1][i], G[rows.length - 1][(i + 1) % NC], cap, 0, TORSO);
  const relaxW = new Map();
  const frames = {};
  for (const [s, sg] of SIDES) {
    const F = (frames['arm' + s] = limbFrame('arm', s)),
      c0 = sg > 0 ? NC / 4 : (NC * 3) / 4,
      j0 = nLow,
      j1 = nLow + nHole;
    const loop = [];
    for (let i = -hw; i < hw; i++) loop.push(G[j0][c0 + i]);
    for (let j = j0; j < j1; j++) loop.push(G[j][c0 + hw]);
    for (let i = hw; i > -hw; i--) loop.push(G[j1][c0 + i]);
    for (let j = j1; j > j0; j--) loop.push(G[j][c0 - hw]);
    const n = loop.length;
    const ang = loop.map((_, k) => {
      const t = ((k - hw) / n) * TAU;
      return -Math.PI / 2 - sg * t;
    });
    const cen = [sg * 0.185, 1.435, -0.012];
    loop.forEach((v, k) => {
      const th = ang[k],
        c = Math.cos(th),
        u = Math.sin(th);
      const p = [
        cen[0] + sg * (0.012 * u - 0.03 * c * c - 0.012 * Math.max(0, -u)),
        cen[1] + u * 0.088,
        cen[2] + c * 0.086,
      ];
      S.P.splice(v * 3, 3, ...p);
    });
    for (let j = Math.max(0, j0 - 6); j < Math.min(rows.length - 1, j1 + 5); j++)
      for (let i = -hw - 6; i <= hw + 6; i++) {
        const di = Math.max(0, Math.abs(i) - hw),
          dj = Math.max(0, j0 - j, j - j1),
          d = Math.hypot(di, dj) / (7 * Q);
        if (d > 0 && d < 1) relaxW.set(G[j][(c0 + i + NC) % NC], 1 - d);
      }
    loop.forEach((v) => relaxW.set(v, 0.5));
    const st = stations(0.0, LEN.arm + LEN.fore, lod ? 0.048 : 0.012, 0.0085 / Q, LEN.arm, 0.09);
    const nT = lod ? 3 : 8,
      a1 = 0.1;
    let prev = loop;
    const ring = (fn, a, bl) => loop.map((v, k) => S.v(fn(k), [ARM, a, Math.cos(ang[k]), Math.sin(ang[k]), bl, sg]));
    const link = (A, B) => {
      for (let k = 0; k < n; k++) S.quad(A[k], A[(k + 1) % n], B[(k + 1) % n], B[k], 0, ARM, k & 1);
    };
    const P0 = loop.map((v) => S.p(v));
    for (let r = 1; r <= nT; r++) {
      const t = r / nT,
        e = t * t * (3 - 2 * t);
      const R = ring(
        (k) => {
          const tgt = limbAt(F, 'arm', a1, ang[k]);
          const u = Math.sin(ang[k]),
            out = Math.sin(Math.PI * t) * (0.018 * Math.max(0, u) + 0.008 * Math.abs(Math.cos(ang[k])));
          const mid = mix(P0[k], tgt, t);
          const rad = norm(add(mul(F.f, Math.cos(ang[k])), mul(F.u, u)));
          return mad(mid, rad, out);
        },
        lerp(-0.03, a1, t),
        e,
      );
      link(prev, R);
      prev = R;
      if (r < nT) R.forEach((v) => relaxW.set(v, 0.8));
    }
    for (const a of st) {
      if (a < a1 + 0.008) continue;
      const R = ring((k) => limbAt(F, 'arm', a, ang[k]), a, 1);
      link(prev, R);
      prev = R;
    }
    const end = S.v(F.at(LEN.arm + LEN.fore + 0.01), [ARM, LEN.arm + LEN.fore, 1, 0, 1, sg]);
    for (let k = 0; k < n; k++) S.tri(prev[k], prev[(k + 1) % n], end, 0, ARM);
  }
  const NB = lod ? 6 : 12,
    bridge = [];
  {
    const pf = S.p(G[0][0]),
      pb = S.p(G[0][NC / 2]);
    for (let k = 1; k < NB; k++) {
      const t = k / NB,
        p = mix(pb, pf, t);
      p[1] -= 0.035 * Math.sin(Math.PI * t);
      bridge.push(S.v(p, [LEG, 0.12, 0, -1, 0.3, 0]));
    }
  }
  const legEnd = 0.64;
  for (const [s, sg] of SIDES) {
    const F = (frames['leg' + s] = limbFrame('leg', s));
    const loop = [];
    if (sg > 0) {
      for (let i = 0; i <= NC / 2; i++) loop.push(G[0][i]);
      loop.push(...bridge);
    } else {
      for (let i = NC / 2; i <= NC; i++) loop.push(G[0][i % NC]);
      loop.push(...[...bridge].reverse());
    }
    const n = loop.length,
      P0 = loop.map((v) => S.p(v));
    const half = NC / 2,
      span = 1.25 * Math.PI;
    const ang = loop.map((_, k) => {
      let t;
      const kk = sg > 0 ? k : (half - k + n) % n;
      if (kk <= half) t = -span / 2 + Math.PI / 2 + (span * kk) / half;
      else t = span / 2 + Math.PI / 2 + ((TAU - span) * (kk - half)) / NB;
      return t;
    });
    const nT = lod ? 5 : 14,
      a1 = 0.24;
    let prev = loop;
    const link = (A, B) => {
      for (let k = 0; k < n; k++) S.quad(A[k], B[k], B[(k + 1) % n], A[(k + 1) % n], 0, LEG, k & 1);
    };
    for (let r = 1; r <= nT; r++) {
      const t = r / nT,
        e = smooth(0, 1, t);
      const R = loop.map((v, k) => {
        const tgt = limbAt(F, 'leg', a1, ang[k]);
        let p = mix(P0[k], tgt, t);
        const c = Math.cos(ang[k]),
          u = Math.sin(ang[k]);
        const b = Math.sin(Math.PI * t) * (0.012 * Math.max(0, -c) + 0.004 * Math.max(0, u) + 0.006 * Math.max(0, c));
        p = [p[0] + sg * u * b, p[1], p[2] + c * b];
        return S.v(p, [LEG, lerp(0.08, a1, t), c, u, e, sg]);
      });
      link(prev, R);
      prev = R;
      R.forEach((v) => relaxW.set(v, 0.8));
    }
    const st = stations(a1, legEnd, lod ? 0.044 : 0.012, 0.009 / Q, LEN.thigh, 0.11);
    for (const a of st.slice(1)) {
      const R = loop.map((v, k) =>
        S.v(limbAt(F, 'leg', a, ang[k]), [LEG, a, Math.cos(ang[k]), Math.sin(ang[k]), 1, sg]),
      );
      link(prev, R);
      prev = R;
      if (a < a1 + 0.06) R.forEach((v) => relaxW.set(v, 0.8 * (1 - (a - a1) / 0.06)));
    }
  }
  for (let j = 0; j < nB; j++) for (let i = 0; i < NC; i++) relaxW.set(G[j][i], 0.8 * (1 - j / nB));
  bridge.forEach((v) => relaxW.set(v, 0.6));
  const rw = new Float32Array(S.n);
  for (const [v, w] of relaxW) rw[v] = w;
  S.relax(rw, 16, 0.5);
  const A = (i, k) => S.A[i * 6 + k];
  const P = (i) => [S.P[i * 3], S.P[i * 3 + 1], S.P[i * 3 + 2]];
  const reg = (i) => A(i, REG);
  const FA = frames.armL,
    FL = frames.legL;
  const armC = (p) => {
    const q = sub([Math.abs(p[0]), p[1], p[2]], FA.o);
    return { a: dot(q, FA.d), c: q[2], u: dot(q, FA.u) };
  };
  const legC = (p) => {
    const q = [Math.abs(p[0]), p[1], p[2]],
      a = (FL.o[1] - q[1]) / -FL.d[1],
      C = FL.at(a);
    return { a, x: q[0] - C[0] - LEG_T(a)[3], z: q[2] - C[2] - LEG_T(a)[2] };
  };
  const LAB = ['suit', 'suitDark', 'flex', 'seam', 'suitGrey', 'patch'];
  const cut = (f, l, sel) => {
    const g = (i) => f(P(i));
    S.cut(g, l, sel);
  };
  const isArm = (l, g) => g === ARM,
    isBody = (l, g) => g !== ARM,
    isT = (l, g) => g === TORSO;
  const wrapA = (t) => Math.atan2(Math.sin(t), Math.cos(t));
  cut(
    (p) => {
      const ax = Math.abs(p[0]);
      return p[1] - collarY(ax, p[2]);
    },
    1,
    isT,
  );
  cut(
    (p) => {
      const ax = Math.abs(p[0]),
        y = p[1],
        zc = -0.012;
      const wdt = 0.052 + 0.012 * smooth(1.2, 1.32, y) - 0.006 * smooth(1.0, 0.8, y);
      const dz = p[2] - zc;
      const bottom = y - (0.665 + 0.9 * Math.max(0, dz + 0.005));
      const top = 1.335 - y - 6 * dz * dz;
      return Math.min(wdt - Math.abs(dz), bottom, (ax - 0.1) * 2, top);
    },
    1,
    isBody,
  );
  cut(
    (p) => {
      const q = armC(p),
        th = wrapA(Math.atan2(q.u, q.c) - Math.PI / 2),
        x = Math.abs(th) * 0.072,
        y = q.a;
      return Math.min(y - 0.03 - 0.2 * x, 0.138 - 0.45 * x - y, 0.066 - x);
    },
    1,
    isArm,
  );
  cut(
    (p) => {
      const q = armC(p),
        th = Math.atan2(q.u, q.c);
      const d = Math.abs(wrapA(th + 1.75 - 0.5 * smooth(0.25, 0.4, q.a)));
      const w = 0.95 + 0.75 * gauss(q.a, 0.3, 0.07) - 0.35 * smooth(0.36, 0.44, q.a);
      return Math.min((w - d) * 0.065, q.a - 0.09 - 0.03 * d);
    },
    2,
    isArm,
  );
  cut((p) => armC(p).a - 0.49, 1, isArm);
  const n = S.n,
    N = S.normals();
  const seamD = new Float32Array(n).fill(1);
  const nb = S.neighbors();
  const lab = new Int32Array(n).fill(-1),
    border = new Uint8Array(n);
  for (let t = 0; t < S.L.length; t++)
    for (let k = 0; k < 3; k++) {
      const v = S.T[t * 3 + k];
      if (lab[v] < 0) lab[v] = S.L[t];
      else if (lab[v] !== S.L[t]) border[v] = 1;
    }
  let front = [];
  for (let i = 0; i < n; i++)
    if (border[i]) {
      seamD[i] = 0;
      front.push(i);
    }
  for (let it = 0; it < 5; it++) {
    const nx = [];
    for (const i of front)
      for (const j of nb[i]) {
        const d =
          seamD[i] +
          Math.hypot(S.P[i * 3] - S.P[j * 3], S.P[i * 3 + 1] - S.P[j * 3 + 1], S.P[i * 3 + 2] - S.P[j * 3 + 2]);
        if (d < seamD[j] - 1e-6) {
          seamD[j] = d;
          nx.push(j);
        }
      }
    front = nx;
  }
  const W = new Array(n),
    shapes = new Shapes(),
    ao = new Float32Array(n).fill(1);
  const H = {
    id: new Int8Array(n).fill(-1),
    loc: new Float32Array(n * 3),
    w: new Float32Array(n),
    tw: new Float32Array(n),
    fold: new Float32Array(n),
    rest: new Float32Array(n),
  };
  const info = {
    reg: new Uint8Array(n),
    a: new Float32Array(n),
    th: new Float32Array(n),
    side: new Int8Array(n),
    share: new Float32Array(n),
  };
  const smoothW = new Float32Array(n);
  const reliefK = lod ? 0.6 : 1,
    dyn = new Map(),
    geoK = 0.8 * reliefK,
    legK = 0.6 * reliefK;
  const chainTw = (u) => {
    const x = clamp(u) * (TW - 1),
      i = Math.min(TW - 2, Math.floor(x));
    return lerp(FORE_TW(i / (TW - 1)), FORE_TW((i + 1) / (TW - 1)), x - i);
  };
  const regOf = new Uint8Array(n);
  for (let t = 0; t < S.L.length; t++)
    for (let k = 0; k < 3; k++) {
      const v = S.T[t * 3 + k];
      if (S.G[t] && !(S.G[t] === ARM && reg(v) < 0.01)) regOf[v] = S.G[t];
    }
  for (let i = 0; i < n; i++) {
    const p = P(i),
      r = regOf[i],
      a = A(i, AL),
      c = A(i, CA),
      u = A(i, SA),
      bl = A(i, BL);
    const sdA = A(i, SD),
      s = r < 0.5 || Math.abs(sdA) < 0.01 ? (p[0] >= 0 ? 'L' : 'R') : sdA > 0 ? 'L' : 'R',
      sg = s === 'L' ? 1 : -1;
    const nr = [N[i * 3], N[i * 3 + 1], N[i * 3 + 2]];
    const push = (sig, d, dir = nr) => shapes.add(sig, i, dir[0] * d, dir[1] * d, dir[2] * d);
    const q = [Math.abs(p[0]), p[1], p[2]];
    let relief = 0;
    info.side[i] = sg;
    if (r < 0.5 || (r > 1.5 && bl < 0.999)) {
      W[i] = torsoW(p);
      const h = hipShare(q[0], p[1], p[2]);
      if (Math.abs(p[0]) < 0.012 && p[1] < 0.95 && (r < 0.5 || bl < 0.3))
        W[i] = [...chain(CH.L.hp, h), ...chain(CH.R.hp, h)];
      if (r > 1.5) W[i] = blend(W[i], legW(s, Math.max(a, 0.17)), smooth(0.6, 1, bl));
      info.share[i] = p[1] < 1.2 ? h : shShare(q);
      smoothW[i] = Math.max(gauss(p[1], 0.9, 0.1), smooth(0.26, 0.14, len(sub(q, BIND.armL))));
    }
    if (r < 0.5) {
      const th = Math.atan2(u, c),
        y = A(i, AL);
      info.reg[i] = TORSO;
      info.a[i] = y;
      info.th[i] = th;
      relief += soft(sample(0, p[1], Math.atan2(p[0], p[2]), dyn), 0.012) * geoK;
      for (const [ch, v] of dyn) push('f_' + CHANNELS[ch], soft(v, 0.016) * geoK);
      const dsh = len(sub(q, [0.17, 1.35, -0.01]));
      ao[i] = 1 - 0.3 * gauss(dsh, 0, 0.07) - 0.2 * smooth(0.95, 0.86, p[1]) * smooth(0.1, 0, q[0]);
      if (y < HEM - 1e-4) ao[i] *= 1 - 0.5 * smooth(HEM - 0.05, HEM, y);
      else if (y < HEM + 1e-4) ao[i] *= 0.8;
      if (y > 1.55) ao[i] *= 0.7;
    } else if (r < 1.5) {
      const F = frames['arm' + s],
        C = armC(p),
        th = Math.atan2(C.u, C.c),
        d = C.a - LEN.arm;
      info.reg[i] = ARM;
      info.a[i] = C.a;
      info.th[i] = th;
      const top = smooth(-0.5, 0.8, u),
        sh = lerp(0.4, 1, smooth(lerp(-0.03, -0.04, top), lerp(0.07, 0.1, top), a));
      info.share[i] = sh;
      W[i] = a < 0.1 ? blend(chain(CH[s].sh, sh), armW(s, C.a), smooth(0.07, 0.1, a)) : armW(s, C.a);
      if (a < 0.12) smoothW[i] = 1 - smooth(0.06, 0.12, a);
      const hi = sg > 0 ? 0 : 2,
        HG = HINGES[hi];
      const hinged = d > -HG.reach1 - 0.03 && d < HG.reach2 + 0.03;
      const rest = sample(sg > 0 ? 1 : 2, C.a, th, dyn);
      for (const [c, v] of dyn) {
        if (hinged && c < 2) H.fold[i] = soft(v, 0.02) * reliefK;
        else push('f_' + CHANNELS[c], soft(v, 0.016) * geoK);
      }
      relief += soft(rest, 0.012) * geoK;
      if (hinged) {
        H.id[i] = hi;
        H.loc.set(sub(p, HG.at), i * 3);
        H.w[i] = smooth(-HG.reach1 - 0.03, -HG.reach1, d) * smooth(HG.reach2 + 0.03, HG.reach2, d);
        H.tw[i] = d > 0 ? chainTw(span(FORE_TW0, C.a)) : 0;
      }
      ao[i] = 1 - 0.3 * gauss(a, 0.02, 0.08) * Math.max(0, -u);
    } else {
      const C = legC(p),
        th = Math.atan2(C.x, C.z),
        d = C.a - LEN.thigh;
      info.reg[i] = LEG;
      info.a[i] = C.a;
      info.th[i] = th;
      if (bl >= 0.999) {
        W[i] = legW(s, C.a);
        info.share[i] = 1;
      }
      const hi = sg > 0 ? 1 : 3,
        HG = HINGES[hi];
      const hinged = d > -HG.reach1 - 0.03 && d < HG.reach2 + 0.03 && bl > 0.5;
      const rest = sample(sg > 0 ? 3 : 4, C.a, th, dyn);
      for (const [c, v] of dyn) {
        if (hinged && (c === 2 || c === 3)) H.fold[i] = soft(v, 0.024) * reliefK;
        else push('f_' + CHANNELS[c], soft(v, 0.016) * legK);
      }
      relief += soft(rest, 0.012) * legK - 0.012 * smooth(0.585, 0.625, C.a);
      if (hinged) {
        H.id[i] = hi;
        const l = qrot(qslerp(QI, HG.straight, smooth(-0.05, 0.05, d)), sub(p, HG.at));
        H.loc.set(l, i * 3);
        H.w[i] = smooth(-HG.reach1 - 0.03, -HG.reach1, d) * smooth(HG.reach2 + 0.03, HG.reach2, d) * smooth(0.5, 1, bl);
        H.tw[i] = d > 0 ? chainTw(span(SHIN_TW0, C.a)) : 0;
      }
      ao[i] *= 1 - 0.3 * smooth(0.3, 0.1, a) * Math.max(0, -u) - 0.3 * smooth(0.57, 0.61, C.a);
    }
    for (let k = 0; k < 3; k++) {
      S.P[i * 3 + k] += nr[k] * relief;
      if (H.id[i] >= 0) H.loc[i * 3 + k] += nr[k] * relief;
    }
  }
  diffuse(W, nb, smoothW, lod ? 5 : 12);
  const g = new Geo();
  const key = new Map(),
    srcOf = [];
  const uvOf = (i, grp, r) => {
    const p = P(i),
      off = UV_STEP * (r + 1);
    if (grp === ARM) {
      const q = armC(p);
      return [Math.atan2(q.u, q.c), q.a + off, RAD[r]];
    }
    if (grp === LEG) {
      const q = legC(p);
      return [Math.atan2(q.x, q.z), q.a + off, RAD[r]];
    }
    return [Math.atan2(p[0], p[2]), p[1] + off, RAD[r]];
  };
  const first = new Int32Array(n).fill(-1);
  for (let t = 0; t < S.L.length; t++) {
    const grp = S.G[t],
      vs = [S.T[t * 3], S.T[t * 3 + 1], S.T[t * 3 + 2]],
      rt = S.P[vs[0] * 3] + S.P[vs[1] * 3] + S.P[vs[2] * 3] < 0 ? 1 : 0;
    const rg = grp === ARM ? 1 + rt : grp === LEG ? 3 + rt : 0,
      uv = vs.map((v) => uvOf(v, grp, rg));
    const wrapFix = Math.max(uv[0][0], uv[1][0], uv[2][0]) - Math.min(uv[0][0], uv[1][0], uv[2][0]) > Math.PI;
    const ids = vs.map((v, k) => {
      const sh = wrapFix && uv[k][0] < 0 ? 1 : 0,
        kk = (v * 16 + rg * 2 + sh) * 8 + S.L[t];
      let id = key.get(kk);
      if (id === undefined) {
        id = g.v(P(v), (uv[k][0] + sh * TAU) * uv[k][2], uv[k][1], {
          ao: ao[v],
          m: Math.min(seamD[v], 0.2),
          w: W[v],
          weld: first[v] >= 0 ? first[v] : undefined,
        });
        if (first[v] < 0) first[v] = id;
        key.set(kk, id);
        srcOf.push(v);
      }
      return id;
    });
    g.tri(LAB[S.L[t]], ...ids);
  }
  const out = new Shapes();
  for (const [sig, m] of shapes.m) {
    const o = new Map();
    for (const [i, d] of m) if (first[i] >= 0) o.set(first[i], d);
    out.m.set(sig, o);
  }
  g.shapes = out;
  /*                                                                     */
  const cloth = (t, p) => {
    const grp = S.G[t],
      rt = S.P[S.T[t * 3] * 3] + S.P[S.T[t * 3 + 1] * 3] + S.P[S.T[t * 3 + 2] * 3] < 0 ? 1 : 0;
    const lab = LAB[S.L[t]];
    if (grp === ARM) {
      const q = armC(p);
      return [1 + rt, q.a, Math.atan2(q.u, q.c), lab];
    }
    if (grp === LEG) {
      const q = legC(p);
      return [3 + rt, q.a, Math.atan2(q.x, q.z), lab];
    }
    return [0, p[1], Math.atan2(p[0], p[2]), lab];
  };
  return { g, frames, S, H, info, first, srcOf, nb, armC, legC, cloth };
}
/*                                 */
export const collarY = (ax, z) =>
  1.522 -
  0.05 * smooth(0.0, 0.1, z) * smooth(0.13, 0.03, ax) -
  0.012 * smooth(0, -0.1, z) +
  0.3 * Math.max(0, ax - 0.11);
/*                                                                                         */
export const KNEE = { top: 0.1, bot: 0.1, pitch: 0.04, half: 1.15, R: 0.088 };
export function kneePanel(d, th) {
  const x = Math.abs(th) * KNEE.R,
    hw = KNEE.half * KNEE.R,
    y = d,
    hh = KNEE.top,
    r = 0.03;
  const qx = x - (hw - r),
    qy = Math.abs(y) - (hh - r);
  return -(Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r);
}
function diffuse(W, nb, m, iters) {
  const act = [];
  for (let i = 0; i < W.length; i++) if (m[i] > 0.02) act.push(i);
  const D = new Map();
  const get = (i) => {
    let d = D.get(i);
    if (!d) {
      d = new Map();
      let s = 0;
      for (const [b, w] of W[i])
        if (w > 0) {
          d.set(b, (d.get(b) || 0) + w);
          s += w;
        }
      for (const [b, w] of d) d.set(b, w / s);
      D.set(i, d);
    }
    return d;
  };
  for (let it = 0; it < iters; it++) {
    const nx = act.map((i) => {
      const o = new Map(),
        k = 0.5 * m[i],
        L = nb[i];
      for (const [b, w] of get(i)) o.set(b, w * (1 - k));
      for (const j of L) for (const [b, w] of get(j)) o.set(b, (o.get(b) || 0) + (w * k) / L.length);
      for (const [b, w] of o) if (w < 0.004) o.delete(b);
      return o;
    });
    act.forEach((i, j) => D.set(i, nx[j]));
  }
  for (const i of act) W[i] = [...D.get(i)];
}

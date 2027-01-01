import { hooked as __hooked, native as __native } from '../host/shothook.js';
import * as __acts from './acts.js';
//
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
  lerp,
  clamp,
  smooth,
  smoother,
  reject,
  qaxis,
  qmul,
  qinv,
  qrot,
  qslerp,
  qlog,
  qexp,
  qlook,
  qaim,
  qfromto,
  qbasis,
  xf,
  xinv,
  mat,
  D2R,
} from './math.js';
import { DIM, fromCom, boneQ, GRIP } from './rig.js';
import { simulate, perform, profile, pulse, track } from './motion.js';
import { reelProp } from './props.js';

export function layoutOf(L) {
  const R = L.ship?.r ?? 4.5;
  const normal = (th) => [0, Math.cos(th * D2R), Math.sin(th * D2R)];
  const hull =
    L.hull ||
    ((x, th, h = 0) => {
      const n = normal(th);
      return [x, n[1] * (R + h), n[2] * (R + h)];
    });
  const rails = {};
  for (const r of L.rails) {
    const a = hull(r.from[0], r.from[1], r.h),
      b = hull(r.to[0], r.to[1], r.h),
      axis = norm(sub(b, a));
    rails[r.id] = {
      ...r,
      a,
      b,
      axis,
      len: dist(a, b),
      n: normal((r.from[1] + r.to[1]) / 2),
      th: (r.from[1] + r.to[1]) / 2,
      at: (x) => mix(a, b, clamp((x - a[0]) / (b[0] - a[0]))),
    };
  }
  return { L, R, normal, hull, rails };
}

/*                                                                                       */
function frameAt(G, o, th, f = [-1, 0, 0]) {
  const n = G.normal(th),
    d = G.normal(th + 90);
  const dir = (a, b, c) => [
    f[0] * a + n[0] * b + d[0] * c,
    f[1] * a + n[1] * b + d[1] * c,
    f[2] * a + n[2] * b + d[2] * c,
  ];
  return {
    o,
    f,
    n,
    d,
    dir,
    P: (a, b, c) => add(o, dir(a, b, c)),
    Q: (up, fwd) => qlook(norm(dir(...fwd)), norm(dir(...up))),
    loc: (p) => {
      const v = sub(p, o);
      return [dot(v, f), dot(v, n), dot(v, d)];
    },
  };
}
/*                                                               */
const comFor = (q, bp, w) => add(w, qrot(q, sub(DIM.com, bp)));
const keys = (K, t) => {
  //
  if (t <= K[0][0]) return K[0][1];
  for (let i = 0; i < K.length - 1; i++)
    if (t <= K[i + 1][0]) {
      const u = smoother(K[i][0], K[i + 1][0], t),
        a = K[i][1],
        b = K[i + 1][1];
      return typeof a === 'number' ? lerp(a, b, u) : mix(a, b, u);
    }
  return K[K.length - 1][1];
};

//
/*                                                                                                                                          */
export function beside(R, lean, tilt, turn) {
  const l = lean * D2R,
    t = tilt * D2R,
    r = turn * D2R;
  const up = [Math.sin(l) * Math.cos(t), Math.sin(t), -Math.cos(l) * Math.cos(t)];
  //
  const fw = [Math.cos(l), 0, Math.sin(l)];
  const ch = [fw[0] * Math.sin(r), -Math.cos(r), fw[2] * Math.sin(r)];
  return R.Q(up, ch);
}
/*                                                                                                                         */
export function along(R, yaw, pitch, roll) {
  const y = yaw * D2R,
    p = pitch * D2R,
    r = roll * D2R;
  const up = [Math.cos(y) * Math.cos(p), Math.sin(p), Math.sin(y) * Math.cos(p)];
  const side = [-Math.sin(y), 0, Math.cos(y)]; //
  const down = norm(reject([0, -1, 0], up));
  return R.Q(up, add(mul(down, Math.cos(r)), mul(side, Math.sin(r))));
}
/*                                                    */
function legAt(s, hip, knee, ab = 4) {
  const sg = s ? -1 : 1,
    h = hip * D2R,
    k = (hip - knee) * D2R,
    a = ab * D2R;
  const th = [Math.sin(a), -Math.cos(h) * Math.cos(a), Math.sin(h) * Math.cos(a)];
  return [
    sg * (0.125 + th[0] * 0.43 + Math.sin(a) * 0.2),
    -0.06 + th[1] * 0.43 - Math.cos(k) * 0.41,
    th[2] * 0.43 + Math.sin(k) * 0.41,
  ];
}
/*                                                                                                      */
function sideCam(R, at, az, el, dist, fov, roll = 0, shift = [0, 0]) {
  const a = az * D2R,
    dir = norm(R.dir(Math.cos(a), el, Math.sin(a)));
  const pos = mad(at, dir, dist),
    f = mul(dir, -1);
  const up = qrot(qaxis(f, roll * D2R), norm(reject(R.n, f))),
    rt = norm(cross(f, up));
  return { position: pos, target: add(at, add(mul(rt, shift[0]), mul(up, shift[1]))), up, fov };
}
/*                                                                                           */
const decay = (tau, on) => (x) => (x <= 0 ? 0 : 1 - (tau * Math.exp(-x / tau) - on * Math.exp(-x / on)) / (tau - on));
/*                                                 */
const byE = (E, a, b, c) =>
  E <= 1 ? lerp(a, b, clamp((E - 0.5) / 0.5, -0.3, 1)) : lerp(b, c, clamp((E - 1) / 0.6, 0, 1.3));

/*                                                                                                                         */
const WORK = {
  q0: [13.5, 25.2, -24.0],
  qw: [9.5, 25.1, -27.4],
  qs: [10.7, 20.1, -35.0],
  qc: [8.7, 10.9, -48.0],
  qe: [-3.2, 16.0, -65.6],
  bw: [0.086, 0.345, 0.501],
  b0: [0.118, 0.548, 0.55],
  cb: [0.207, 0.661, 0.6],
  em: [0.182, 0.248, 0.441],
  sep: -0.31,
  c5: 0.365,
  tau: 0.848,
  tauP: 0.952,
  k1: 0.17,
  swing: [-10.0, 4.0, 0],
};
const WORK_CAM = {
  position: [9.33, 4.15, 4.38],
  target: [10.9, 2.14, 4.8],
  up: [0, 0.469, 0.883],
  fov: 50,
  to: [8.02, 4.07, 4.8],
  targetTo: [8.8, 1.62, 4.99],
};
const WORK_SUN = [-0.819, 0.409, 0.402];

/*                                     */
function crossPath(G, E, opt) {
  const fw = G.rails.fwd,
    af = G.rails.aft,
    bar = G.rails.push;
  const P = (k, v) => opt[k] ?? WORK[k] ?? v,
    N = (a, b, c) => byE(E, a, b, c);
  const Fr = frameAt(G, fw.b, fw.th),
    Ar = frameAt(G, af.a, af.th);
  const onF = (s) => fw.at(fw.b[0] - s),
    onA = (s) => af.at(af.a[0] - s);
  //
  let gL = onF(-0.12),
    gR = onF(-0.3),
    axB = fw.axis;
  if (bar) {
    gL = mix(bar.a, bar.b, 0.82);
    gR = mix(bar.a, bar.b, 0.18);
    axB = bar.axis;
  }
  const gm = mix(gL, gR, 0.5);
  const qw = P('qw'),
    bw = P('bw'),
    q0a = P('q0'),
    b0 = P('b0');
  const deep = N(0.7, 1, P('deep', 1.15));
  const q0 = along(Fr, ...mix(qw, q0a, deep)),
    qW = along(Fr, ...qw),
    qS = along(Fr, ...P('qs'));
  const c0 = comFor(q0, mix(bw, b0, deep), gm),
    cW = comFor(qW, bw, gm);
  //
  const qc = P('qc'),
    qC = along(Ar, ...qc);
  const cH = 0,
    oH = 1,
    cb = P('cb');
  const c5 = P('c5'),
    g5 = onA(c5);
  const cC = comFor(qC, cb, g5);
  //
  const go = norm(sub(cC, cW)),
    T = N(0.56, 0.49, 0.36),
    tGl = N(1.74, 1.19, 0.9);
  const sk = N(...P('sk', [1.6, 1.4, 0.8])),
    kS = pulse([0, 0, 0], [1, 0, 0], 1, sk).dc[0];
  const share = N(...P('share', [0.05, 0.06, 0.12])),
    vg = dist(cC, cW) / (tGl + T * (share + (1 - share) * kS)),
    vG = mul(go, vg),
    vi = share * vg;
  const vIn = mul(go, vi);
  const shove = pulse(vIn, vG, T, sk),
    stroke = len(shove.dc);
  const tG = N(2.8, 2.3, 2.0),
    tS = tG - tGl,
    tW = tS - T,
    tH = tG + N(1.0, 1.0, 0.85);
  const wG = mul(qlog(qmul(qC, qinv(qS))), 1 / tGl);
  //
  const qe = P('qe'),
    qE = along(Ar, ...qe);
  const g6 = onA(c5 + P('sep'));
  const cE = comFor(qE, P('em'), mix(g5, g6, 0.5));
  const eb = xf(xinv(fromCom(qE, cE)), g5);
  const D = 5.0 - tG;
  const F = decay(P('tau') * N(1.15, 1, 0.85), P('on', 0.3) * N(1.3, 1, 0.75)),
    Fn = F(D);
  const FP = decay(P('tauP') * N(1.15, 1, 0.85), 0.2),
    FPn = FP(D);
  const shB = [0.215, 0.445, 0],
    d0 = sub(cb, shB),
    d1 = sub(eb, shB),
    dq = qfromto(norm(d0), norm(d1));
  const give = N(0.03, 0.06, 0.09),
    k1 = P('k1') * N(1.1, 1, 0.85),
    carry = (x) => x * Math.exp(-x / k1);
  const over = N(0.04, 0.12, 0.2) * P('over', 1);
  //
  const tail = P('tail', 0.15),
    prog = (f, fn, x) => ((1 - tail) * f(x)) / fn + tail * (x / D) * (0.6 + 0.4 * (x / D));
  const ov = (x) => {
    const u = clamp(x / D);
    return over * Math.sin(Math.PI * u) ** 2 * (1 - u) * 2.2;
  };
  const sw = P('swing'),
    swA = N(0.6, 1, 1.3);
  const follow = (t) => {
    const x = Math.max(0, t - tG),
      e = prog(F, Fn, x) + ov(x),
      ep = prog(FP, FPn, x),
      u = clamp(x / D);
    const bell = Math.sin(Math.PI * Math.pow(u, 0.8)) ** 2 * swA;
    const q = along(
      Ar,
      lerp(qc[0], qe[0], e) + sw[0] * bell,
      lerp(qc[1], qe[1], e) + sw[1] * bell,
      lerp(qc[2], qe[2], e) + sw[2] * bell,
    );
    const reach = lerp(len(d0), len(d1), ep) - give * Math.sin(Math.PI * clamp(x / 0.8)) ** 2;
    const b = mad(shB, qrot(qslerp([0, 0, 0, 1], dq, ep), norm(d0)), reach),
      f = carry(x);
    return { c: mad(comFor(q, b, g5), vG, f), q: qmul(qexp(mul(wG, f)), q) };
  };
  return {
    P,
    N,
    Fr,
    Ar,
    fw,
    af,
    bar,
    gL,
    gR,
    axB,
    gm,
    q0,
    qW,
    qS,
    c0,
    cW,
    qC,
    cH,
    oH,
    g5,
    g6,
    cC,
    cE,
    qE,
    vG,
    vIn,
    vi,
    shove,
    stroke,
    tG,
    tS,
    tW,
    tH,
    wG,
    follow,
  };
}

function crossTrack(K) {
  const { c0, cW, q0, qW, qS, vIn, wG, shove, tG, tS, tW, follow, contacts } = K;
  const v0 = mul(norm(sub(cW, c0)), 0.15);
  return simulate({
    t0: -0.6,
    t1: 5.2,
    c: mad(c0, v0, -0.6),
    v: v0,
    q: q0,
    w: [0, 0, 0],
    contacts,
    phases: [
      { t0: -0.6, t1: 0, c: c0, v: v0, q: q0 },
      { t0: 0, t1: tW, c: cW, v: vIn, q: qW },
      { t0: tW, t1: tS, q: qS, w: wG, drive: (st, t, dt, u) => ({ a: shove.a(u) }) },
      { t0: tG, t1: 6, follow },
    ],
  });
}

/*                                                                                                                      */
function crossCam(G) {
  const dx = G.rails.aft.a[0] - 8.8,
    sh = (v) => [v[0] + dx, v[1], v[2]],
    r3 = (v) => v.map((x) => +x.toFixed(3)),
    W = WORK_CAM;
  const at = (u) => {
    const b = Math.sin(Math.PI * u) ** 2,
      pos = sh(mix(W.position, W.to, u)),
      tg = sh(mix(W.target, W.targetTo, u));
    const f = norm(sub(tg, pos)),
      r = norm(cross(f, W.up)),
      up = cross(r, f);
    return {
      position: mad(pos, f, -0.15 * b),
      target: add(tg, add(mul(r, 0.2 * b), mul(up, -0.2 * b))),
      up: W.up,
      fov: W.fov,
    };
  };
  const keys = [];
  for (let i = 0; i <= 10; i++) {
    const k = at(i / 10);
    keys.push({ t: i / 2, position: r3(k.position), target: r3(k.target), up: k.up, fov: k.fov });
  }
  const cam = { ease: 'linear', keys };
  return { at, K0: at(0), K1: at(1), cam, sun: WORK_SUN, focus: { center: sh([9.7, 1.9, 4.9]), radius: 3.5 } };
}

function traverse6(G, E = 1, opt = {}) {
  const K = crossPath(G, E, opt),
    { P, N, fw, af, gL, gR, axB, cH, oH, g5, g6, tG, tS, tW, tH } = K;
  const C = crossCam(G);
  const see = { eye: C.K1.position, show: P('show', 3) };
  const rel = N(0.6, 0.5, 0.42);
  const contacts = (K.contacts = [
    {
      hand: 1,
      t0: -0.8,
      t1: tS,
      p: gR,
      axis: axB,
      out: fw.n,
      release: rel,
      room: 2,
      rollSpan: 80,
      ...(K.bar ? { thumb: 1 } : {}),
      ...see,
      eye: C.K0.position,
    },
    {
      hand: 0,
      t0: -0.8,
      t1: tS,
      p: gL,
      axis: axB,
      out: fw.n,
      release: rel,
      room: 2,
      rollSpan: 80,
      ...(K.bar ? { thumb: -1 } : {}),
      ...see,
      eye: C.K0.position,
    },
    {
      hand: cH,
      t0: tG,
      t1: 9,
      p: g5,
      axis: af.axis,
      out: af.n,
      reach: Math.min(0.7, (tG - tS) * 0.55),
      slip: 60,
      rollSpan: 110,
      room: 2,
      ...see,
    },
    { hand: oH, t0: tH, t1: 9, p: g6, axis: af.axis, out: af.n, reach: 0.6, slip: 40, rollSpan: 80, room: 2, ...see },
  ]);
  const tr = crossTrack(K);
  if (opt.dry) return { ...K, tr, track: tr, C, proposedCamera: C.cam, proposedSun: C.sun, K0: C.K0, K1: C.K1 };
  //
  const A = N(0.6, 1, 1.3),
    amp = (h, k, h0 = 22, k0 = 46) => [h0 + (h - h0) * A, k0 + (k - k0) * A];
  const lw = P('lw', [20, 66]),
    le = P('le', [26, 56]),
    l0 = P('l0', [22, 44]);
  const LK = [
    [-1, l0],
    [0, l0],
    [tW, amp(...lw)],
    [tS + 0.2, amp(4, 20)],
    [tG - 0.2, [12, 34]],
    [tG + 0.55, amp(30, 62)],
    [tH + 0.35, [14, 38]],
    [5.5, le],
  ];
  //
  const tw = P('tw', [0, -0.15, -0.3]),
    sd = P('sd', [0, -0.1, -0.2]);
  const TW = [
      [0, tw[0]],
      [tS, tw[0]],
      [tG, tw[1]],
      [tH + 0.3, tw[2]],
    ],
    SD = [
      [0, sd[0]],
      [tS, sd[0]],
      [tG, sd[1]],
      [tH + 0.3, sd[2]],
    ];
  const perf = perform(tr, {
    contacts,
    energy: Math.min(E, 1.3),
    hullR: G.R,
    clear: P('clear', 0.26),
    legIn: -0.1,
    armFwd: 1,
    armOut: [[0.12, 0, 0.04], null],
    pitch: 0.3,
    splay: 0.1,
    toe: 0.05,
    legUp: -0.3,
    legFwd: 0.7,
    legMax: N(0.05, 0.08, 0.11),
    legK: 60,
    legD: 13,
    pair: true,
    pelvis: (t) => [
      -0.04 -
        0.12 *
          A *
          keys(
            [
              [0, 0.2],
              [tW, P('pw', 0.5)],
              [tS + 0.2, -0.5],
              [tG, 0.2],
              [tG + 0.5, 1],
              [tH + 0.3, 0.3],
              [5.5, 0.8],
            ],
            t,
          ),
      keys(TW, t),
      keys(SD, t),
    ],
    legs: (s, t) => {
      const k = keys(LK, t - 0.08 * s);
      return legAt(s, Math.max(2, k[0] + 6 * s), Math.max(16, k[1] + 8 * s), s ? 3 : -2);
    },
    free: (s, t) => {
      const sg = s ? -1 : 1;
      //
      const back = smooth(tW, tS, t) * (1 - smooth(tS + 0.1, tS + Math.min(0.8, (tG - tS) * 0.7), t));
      const out = s === cH ? [sg * 0.46, 0.2, 0.42] : [sg * 0.5, 0.1, 0.38];
      if (s === cH)
        return {
          wrist: mix([sg * 0.42, 0.56, 0.42], out, back),
          ang: [lerp(-8, 8, back), 4, lerp(50, 30, back)],
          grip: lerp(0.15, 0.25, back),
          pole: [sg * 0.9, -0.6, 0.1],
        };
      return {
        wrist: mix(P('fa', [sg * 0.62, 0.5, 0.22]), out, back),
        ang: [6, 5, 35],
        grip: 0.3,
        pole: [sg * 0.8, -0.5, -0.4],
      };
    },
  });
  perf.proposedCamera = C.cam;
  perf.proposedSun = C.sun;
  perf.proposedFocus = C.focus;
  //
  perf.softContacts = [
    {
      tether: 'A',
      anchor: G.hull(fw.b[0] + 0.2, (K.bar ? K.bar.from[1] : fw.th) - 3, 0.1),
      keep: true,
      side: 1,
      taut: false,
      slack: 0.3,
    },
  ];
  perf.events = [
    { t: 0, dur: tW, who: 'A', what: 'wind-up over the bar' },
    { t: tW, dur: tS - tW, who: 'A', what: 'shove' },
    { t: tS, dur: tG - tS, who: 'A', what: 'glide' },
    { t: tG, dur: tH - tG, who: 'A', what: 'catch and swing' },
    { t: tH, dur: 5 - tH, who: 'A', what: 'second hand on, settle' },
  ];
  return perf;
}
/*                                                                                        */
const PROTO = {
  qe: [30, -8, 94],
  em: [-0.55, 0.72, 0.2],
  two: 0,
  withB: false,
  l0: [
    [30, 56, 2],
    [38, 66, 2],
  ],
  l1: [
    [42, 74, 2],
    [54, 86, 2],
  ],
  l2: [
    [46, 78, 2],
    [58, 90, 2],
  ],
  fa: [0.42, 0.14, 0.36],
  fb: [0.38, 0.2, 0.42],
  fp: [0.7, -0.7, -0.1],
};
//
const PROTO_CAM = [
  [
    [9.408, 1.405, 5.256],
    [10.59, 2.893, 4.112],
  ],
  [
    [9.183, 1.296, 5.357],
    [10.372, 2.818, 4.19],
  ],
  [
    [8.955, 1.169, 5.471],
    [10.169, 2.748, 4.263],
  ],
  [
    [8.739, 1.04, 5.584],
    [9.98, 2.681, 4.331],
  ],
  [
    [8.547, 0.928, 5.683],
    [9.805, 2.619, 4.395],
  ],
  [
    [8.39, 0.848, 5.756],
    [9.643, 2.56, 4.455],
  ],
  [
    [8.271, 0.805, 5.799],
    [9.495, 2.506, 4.509],
  ],
  [
    [8.183, 0.794, 5.817],
    [9.36, 2.457, 4.56],
  ],
  [
    [8.112, 0.793, 5.827],
    [9.239, 2.411, 4.605],
  ],
  [
    [8.044, 0.785, 5.84],
    [9.13, 2.371, 4.646],
  ],
  [
    [7.986, 0.778, 5.852],
    [9.034, 2.334, 4.683],
  ],
];
const PROTO_UP = [0, 0.642, 0.766],
  PROTO_SUN = [0.331, -0.23, 0.915];
/*                                                                                                                     */
function protoCam(G, opt) {
  const dx = G.rails.aft.a[0] - 8.8,
    sh = (v) => [v[0] + dx, v[1], v[2]],
    sun = opt.sun || PROTO_SUN;
  if (opt.cam === false) return { at: () => ({ position: G.hull(8 + dx, 85, 2) }), sun };
  if (opt.cam) {
    const W = opt.cam,
      cam = {
        ...W,
        position: sh(W.position),
        target: sh(W.target),
        to: sh(W.to || W.position),
        targetTo: sh(W.targetTo || W.target),
      };
    return {
      cam,
      sun,
      at: (u) => ({
        position: mix(cam.position, cam.to, u),
        target: mix(cam.target, cam.targetTo, u),
        up: cam.up,
        fov: cam.fov,
      }),
    };
  }
  const K = PROTO_CAM.map(([p, t], i) => ({ t: i / 2, position: sh(p), target: sh(t), up: PROTO_UP, fov: 60 }));
  const at = (u) => {
    const x = clamp(u) * 10,
      i = Math.min(9, Math.floor(x));
    return {
      position: mix(K[i].position, K[i + 1].position, x - i),
      target: mix(K[i].target, K[i + 1].target, x - i),
      up: PROTO_UP,
      fov: 60,
    };
  };
  return { cam: { ease: 'linear', keys: K }, at, sun, focus: { center: sh([9.8, 2.2, 4.7]), radius: 3.5 } };
}
/*                                                                                                  */
/*                                                                                     */
function staged(G) {
  const fw = G.rails.fwd,
    af = G.rails.aft;
  if (!fw || !af || Math.abs(fw.b[0] - af.a[0] - 1.8) < 0.01) return G;
  const a = mad(af.a, af.axis, af.a[0] - (fw.b[0] - 1.8)),
    b = af.b;
  return {
    ...G,
    rails: {
      ...G.rails,
      aft: {
        ...af,
        a,
        from: [a[0], af.from[1]],
        len: dist(a, b),
        at: (x) => mix(a, b, clamp((x - a[0]) / (b[0] - a[0]))),
      },
    },
  };
}
export function traverse(G, E = 1, opt = {}) {
  return opt.variant === 'drop-6'
    ? traverse6(staged(G), E, opt)
    : opt.variant === 'drop-7'
      ? traverse7(staged(G), E, opt)
      : opt.variant === 'drop-8'
        ? traverse8(G, E, opt)
        : traverse9(G, E, opt);
}
const optOf = (cfg) => {
  const pace = cfg.pace || (cfg.slower || cfg.variant === 'slower' ? 'slower' : null);
  const dur = cfg.duration || cfg.dur;
  return cfg.variant || pace || dur
    ? {
        ...(cfg.variant ? { variant: cfg.variant } : {}),
        ...(pace ? { pace } : {}),
        ...(dur ? { dur } : {}),
        ...cfg.opt,
      }
    : cfg.opt;
};
const withB = (cfg) =>
  cfg.withB ??
  (optOf(cfg)?.variant === 'drop-6'
    ? false
    : (cfg.opt?.withB ?? (optOf(cfg)?.variant === 'drop-7' ? PROTO.withB : CUT2.withB)));

function traverse7(G, E = 1, opt = {}) {
  const fw = G.rails.fwd,
    af = G.rails.aft,
    bar = G.rails.push;
  const N = (a, b, c) => byE(E, a, b, c),
    ex = (a, b) => lerp(a, b, N(0.3, 1, 1.5));
  const P = (k, v) => opt[k] ?? PROTO[k] ?? v;
  const Fr = frameAt(G, fw.b, fw.th),
    Ar = frameAt(G, af.a, af.th);
  const tW = P('tW', N(0.5, 0.55, 0.62)),
    tS = tW + P('T', N(0.75, 0.61, 0.5)),
    tG = tS + P('tg', N(1.5, 1.0, 0.8)),
    tH = tG + P('th', N(1.2, 1.2, 1.1));
  const onF = (s) => fw.at(fw.b[0] - s),
    onA = (s) => af.at(af.a[0] - s);
  const R = 1,
    Lh = 0;
  //
  let gL = onF(-0.12),
    gR = onF(-0.3),
    axB = fw.axis;
  if (bar) {
    gL = mix(bar.a, bar.b, P('bl', 0.8));
    gR = mix(bar.a, bar.b, P('br', 0.15));
    axB = bar.axis;
  }
  const gm = mix(gL, gR, 0.5);
  const q0 = along(Fr, ...P('q0', [0, 5, 20])),
    qW = along(Fr, ...P('qw', [0.32, 0.8, 12])),
    qS = along(Fr, ...P('qs', [-5.6, 9.63, 20.06]));
  const cW = comFor(qW, P('bw', [0.06, 0.6, 0.43]), gm);
  //
  const qC = along(Ar, ...P('qc', [-8, 4, 55]));
  const cH = P('ch', 1),
    oH = 1 - cH,
    cs = cH ? -1 : 1;
  const cb0 = P('cb', [-0.45, 0.7, 0.36]),
    cb = [cs * Math.abs(cb0[0]), cb0[1], cb0[2]];
  const c5 = P('c5', 0.2),
    g5 = onA(c5);
  const cC = comFor(qC, cb, g5);
  const vIn = mul(norm(Fr.dir(1, 0.05, 0)), N(0.3, 0.45, 0.5));
  const T = tS - tW,
    sk = P('skew', N(0.9, 0.7, 0.55)),
    kS = pulse([0, 0, 0], [1, 0, 0], T, sk).dc[0];
  const vG = mul(sub(sub(cC, cW), mul(vIn, T - kS)), 1 / (kS + tG - tS));
  const shove = pulse(vIn, vG, T, sk);
  const wG = mul(qlog(qmul(qC, qinv(qS))), 1 / (tG - tS));
  //
  const qe = P('qe');
  const qE = along(Ar, ...qe);
  const em = P('em'),
    sep = P('sep', 0.17),
    two = P('two', 0);
  const leftAhead = dot(qrot(qE, [1, 0, 0]), af.axis) > 0 ? 1 : -1;
  const g6 = onA(c5 + (P('sep2') ?? -cs * leftAhead * 2 * sep));
  const cE = comFor(qE, em, two ? mix(g5, g6, 0.5) : g5);
  const c0 = add(mad(cW, Fr.f, -P('lead', N(0.18, 0.25, 0.3))), Fr.dir(0, 0.03, 0));
  const v0 = mul(Fr.f, 0.45 * N(0.75, 1, 1.15));
  const contacts = [
    { hand: R, t0: -0.3, t1: tS, p: gR, axis: axB, out: fw.n, release: 0.35 },
    {
      hand: Lh,
      t0: P('i2', tW - 0.15),
      t1: tS - P('oL', 0.12),
      p: gL,
      axis: axB,
      out: fw.n,
      reach: 0.42,
      release: 0.5,
    },
    {
      hand: cH,
      t0: tG,
      t1: 9,
      p: g5,
      axis: af.axis,
      out: af.n,
      reach: Math.min(0.65, (tG - tS) * 0.7),
      slip: 40,
      rollSpan: 60,
    },
    ...(two
      ? [{ hand: oH, t0: tH, t1: 9, p: g6, axis: af.axis, out: af.n, reach: 0.55, slip: 40, rollSpan: 80, room: 2 }]
      : []),
  ];
  //
  const b1 = xf(xinv(fromCom(qE, cE)), g5);
  const shB = [cs * 0.215, 0.445, 0],
    d0 = sub(cb, shB),
    d1 = sub(b1, shB),
    dq = qfromto(norm(d0), norm(d1));
  const tau = P('tau', 1.1) * N(1.1, 1, 0.8),
    on = N(0.2, 0.15, 0.12);
  //
  const F = (x) => (x <= 0 ? 0 : 1 - (tau * Math.exp(-x / tau) - on * Math.exp(-x / on)) / (tau - on));
  const Fn = F(5.0 - tG),
    over = N(0, 0.06, 0.18) * P('over', 1);
  const ov = (x) => {
    const u = clamp(x / (5.0 - tG));
    return over * Math.sin(Math.PI * u) ** 2 * (1 - u) * 2.2;
  };
  const raw = (x) => {
    const e = F(x) / Fn,
      q = qmul(qexp(mul(qlog(qmul(qE, qinv(qC))), e + ov(x))), qC);
    const reach = lerp(len(d0), len(d1), e) + P('ext', 0.04) * N(0.5, 1, 1.5) * Math.sin(Math.PI * clamp(x / 0.9));
    const b = mad(shB, qrot(qslerp([0, 0, 0, 1], dq, e), norm(d0)), reach);
    return { q, c: comFor(q, b, g5) };
  };
  //
  const k1 = P('k1', 0.3) * N(1.1, 1, 0.85);
  const carry = (x) => x * Math.exp(-x / k1);
  const follow = (t) => {
    const x = Math.max(0, t - tG),
      r = raw(x),
      f = carry(x);
    return { c: mad(r.c, vG, f), q: qmul(qexp(mul(wG, f)), r.q) };
  };
  const tr = simulate({
    t0: -0.6,
    t1: 5.2,
    c: mad(c0, v0, -0.6),
    v: v0,
    q: q0,
    w: [0, 0, 0],
    contacts,
    phases: [
      { t0: -0.6, t1: 0, c: c0, v: v0, q: q0 },
      { t0: 0, t1: tW, c: cW, v: vIn, q: qW },
      { t0: tW, t1: tS, q: qS, w: wG, drive: (st, t, dt, u) => ({ a: shove.a(u) }) },
      { t0: tG, t1: 6, follow },
    ],
  });
  const C = protoCam(G, opt);
  if (opt.dry)
    return {
      tr,
      track: tr,
      contacts,
      g5,
      g6,
      c0,
      cW,
      cC,
      cE,
      qC,
      qE,
      tW,
      tS,
      tG,
      tH,
      Ar,
      vG,
      gL,
      gR,
      cH,
      oH,
      C,
      stroke: len(shove.dc),
      proposedCamera: C.cam,
      proposedSun: C.sun,
      K0: C.at(0),
      K1: C.at(1),
    };
  //
  const LK = [
    [
      -1,
      [
        [18, 44, 5],
        [26, 56, 5],
      ],
    ],
    [
      tW,
      [
        [24, 54, 5],
        [32, 62, 5],
      ],
    ],
    [
      tS + 0.15,
      [
        [10, 32, 3],
        [16, 42, 3],
      ],
    ],
    [
      tG - 0.2,
      [
        [16, 42, 3],
        [24, 54, 3],
      ],
    ],
    [
      tG + 0.8,
      P('l0', [
        [20, 42, 1],
        [23, 47, 1],
      ]),
    ],
    [
      tH + 0.2,
      P('l1', [
        [28, 52, 1],
        [32, 58, 1],
      ]),
    ],
    [
      5.2,
      P('l2', [
        [34, 60, 1],
        [39, 67, 1],
      ]),
    ],
  ];
  const LKs = [0, 1].map((s) => LK.map(([k, v]) => [k, v[s]]));
  const perf = perform(tr, {
    contacts,
    energy: clamp(E, 0.5, 1.3),
    hullR: G.R,
    clear: 0.36,
    pitch: 0.35,
    splay: 0.12,
    toe: 0.05,
    legUp: -0.3,
    legFwd: 0.7,
    legMax: N(0.05, 0.07, 0.1),
    legK: 70,
    legD: 16,
    pelvis: (t) => [
      -0.06 -
        0.08 *
          keys(
            [
              [0, 0.3],
              [tW, 1],
              [tS + 0.2, 0],
              [tG + 0.8, 0.3],
              [5, 0.9],
            ],
            t,
          ),
      0,
      0,
    ],
    legs: (s, t) => {
      const k = keys(LKs[s], t);
      return legAt(s, lerp(18, k[0], ex(0.6, 1)), lerp(40, k[1], ex(0.6, 1)), k[2]);
    },
    free: (s, t) => {
      const sg = s ? -1 : 1;
      const back = smooth(tW, tS - 0.1, t) * (1 - smooth(tS - 0.1, tS + Math.min(0.8, (tG - tS) * 0.8), t));
      const out = s === cH ? [sg * 0.4, N(0.06, 0.06, 0.2), N(0.24, 0.24, 0.32)] : [sg * 0.4, 0.06, 0.24];
      if (s === cH)
        return {
          wrist: mix(P('la', [sg * 0.44, 0.66, 0.34]), out, back),
          ang: [lerp(-10, 8, back), 4, lerp(45, 30, back)],
          grip: lerp(0.15, 0.25, back),
          pole: [sg * 0.6, -0.4, -0.6],
        };
      const swg = smooth(tG, tG + 0.7, t);
      let w = mix([sg * 0.42, 0.26, 0.32], out, back);
      w = mix(w, P('fa', [sg * 0.5, 0.2, 0.28]), swg);
      w = mix(w, P('fb', [sg * 0.44, 0.26, 0.36]), smooth(tH, 5.4, t));
      return {
        wrist: w,
        ang: [6, 5, 35],
        grip: 0.3,
        pole: mix([sg * 0.8, -0.6, -0.3], P('fp', [sg * 0.8, -0.6, -0.3]), swg),
      };
    },
  });
  if (C.cam) {
    perf.proposedCamera = C.cam;
    perf.proposedSun = C.sun;
    if (C.focus) perf.proposedFocus = C.focus;
  }
  //
  perf.softContacts = [
    {
      tether: 'A',
      anchor: G.hull(fw.b[0] + P('tx', 0.2), (bar ? bar.from[1] : fw.th) - P('tth', 3), 0.1),
      keep: true,
      side: P('ts', -1),
      taut: false,
      slack: 0.3,
    },
  ];
  perf.events = [
    { t: 0, dur: tW, who: 'A', what: 'hauls in to the bar' },
    { t: tW, dur: tS - tW, who: 'A', what: 'shove' },
    { t: tS, dur: tG - tS, who: 'A', what: 'glide' },
    { t: tG, dur: tH - tG, who: 'A', what: 'catch and swing' },
    { t: tH, dur: 5 - tH, who: 'A', what: 'settle' },
  ];
  return perf;
}
/*                                              */
const CUT2 = {
  ...PROTO,
  withB: true,
  two: 0,
  ch: 1,
  x5: 9.0,
  sep: 0.3,
  qc: [-20, 14, 70],
  cb: [-0.52, 0.36, 0.41],
  qe: [26, 8, 76],
  em: [-0.7, 0.45, 0.32],
  l1: [
    [36, 66, 3],
    [44, 76, 3],
  ],
  l2: [
    [38, 68, 3],
    [48, 80, 3],
  ],
  fa: [0.4, 0.12, 0.36],
  fb: [0.36, 0.14, 0.4],
  fp: [0.7, -0.7, -0.1],
};
const CUT2_CAM = {
  up: [0, 0.469, 0.883],
  fov: 50,
  keys: [
    { t: 0, position: [10.473, 0.973, 5.412], target: [11.272, 2.347, 4.305] },
    { t: 0.5, position: [10.284, 0.924, 5.473], target: [11.051, 2.347, 4.335] },
    { t: 1, position: [9.983, 0.815, 5.603], target: [10.676, 2.342, 4.396] },
    { t: 1.5, position: [9.59, 0.646, 5.797], target: [10.161, 2.31, 4.5] },
    { t: 2, position: [9.211, 0.452, 6.019], target: [9.614, 2.264, 4.622] },
    { t: 2.5, position: [8.963, 0.283, 6.22], target: [9.166, 2.234, 4.728] },
    { t: 3, position: [8.866, 0.162, 6.377], target: [8.859, 2.226, 4.804] },
    { t: 3.5, position: [8.85, 0.077, 6.494], target: [8.657, 2.219, 4.862] },
    { t: 4, position: [8.843, 0.025, 6.57], target: [8.526, 2.211, 4.904] },
    { t: 4.5, position: [8.81, 0.015, 6.603], target: [8.454, 2.213, 4.927] },
    { t: 5, position: [8.771, 0.003, 6.63], target: [8.39, 2.208, 4.948] },
  ],
};
const CUT2_SUN = [0.65, -0.27, 0.711];
function cut2Cam(G, opt) {
  const W = opt.cam ?? CUT2_CAM,
    dx = G.rails.fwd.b[0] - 10.6,
    sh = (v) => [v[0] + dx, v[1], v[2]],
    sun = opt.sun || CUT2_SUN;
  if (!W) return { at: () => ({ position: G.hull(9 + dx, 90, 2.5) }), sun };
  const K = W.keys
    ? W.keys.map((k) => ({ up: W.up, fov: W.fov, ...k, position: sh(k.position), target: sh(k.target) }))
    : [
        { t: 0, position: sh(W.position), target: sh(W.target), up: W.up, fov: W.fov },
        { t: 5, position: sh(W.to || W.position), target: sh(W.targetTo || W.target), up: W.upTo || W.up, fov: W.fov },
      ];
  const at = (u) => {
    const t = clamp(u) * 5;
    let i = 0;
    while (i < K.length - 2 && t > K[i + 1].t) i++;
    const e = clamp((t - K[i].t) / (K[i + 1].t - K[i].t));
    return {
      position: mix(K[i].position, K[i + 1].position, e),
      target: mix(K[i].target, K[i + 1].target, e),
      up: mix(K[i].up, K[i + 1].up, e),
      fov: K[i].fov,
    };
  };
  return { cam: { ease: 'linear', keys: K }, at, sun, focus: { center: sh([9.6, 2.2, 4.6]), radius: 4 } };
}
function traverse8(G, E = 1, opt = {}) {
  const fw = G.rails.fwd,
    af = G.rails.aft,
    bar = G.rails.push;
  const N = (a, b, c) => byE(E, a, b, c),
    ex = (a, b) => lerp(a, b, N(0.3, 1, 1.5));
  const P = (k, v) => opt[k] ?? CUT2[k] ?? v;
  const Fr = frameAt(G, fw.b, fw.th),
    Ar = frameAt(G, af.a, af.th);
  const tW = P('tW', N(0.5, 0.55, 0.62)),
    tS = tW + P('T', N(0.75, 0.61, 0.5)),
    tG = tS + P('tg', N(1.5, 1.0, 0.8)),
    tH = tG + P('th', N(1.2, 1.2, 1.1));
  const onF = (s) => fw.at(fw.b[0] - s),
    atA = (x) => mad(af.a, af.axis, af.a[0] - x - (fw.b[0] - 10.6));
  const R = 1,
    Lh = 0;
  //
  let gL = onF(-0.12),
    gR = onF(-0.3),
    axB = fw.axis;
  if (bar) {
    gL = mix(bar.a, bar.b, P('bl', 0.8));
    gR = mix(bar.a, bar.b, P('br', 0.15));
    axB = bar.axis;
  }
  const gm = mix(gL, gR, 0.5);
  const q0 = along(Fr, ...P('q0', [0, 5, 20])),
    qW = along(Fr, ...P('qw', [0.32, 0.8, 12])),
    qS = along(Fr, ...P('qs', [-5.6, 9.63, 20.06]));
  const cW = comFor(qW, P('bw', [0.06, 0.6, 0.43]), gm);
  //
  const qC = along(Ar, ...P('qc', [-8, 4, 55]));
  const cH = P('ch', 1),
    oH = 1 - cH,
    cs = cH ? -1 : 1;
  const cb0 = P('cb', [-0.45, 0.7, 0.36]),
    cb = [cs * Math.abs(cb0[0]), cb0[1], cb0[2]];
  const g5 = atA(P('x5', 8.7));
  const cC = comFor(qC, cb, g5);
  const vIn = mul(norm(Fr.dir(1, 0.05, 0)), N(0.3, 0.45, 0.5));
  const T = tS - tW,
    sk = P('skew', N(0.9, 0.7, 0.55)),
    kS = pulse([0, 0, 0], [1, 0, 0], T, sk).dc[0];
  const vG = mul(sub(sub(cC, cW), mul(vIn, T - kS)), 1 / (kS + tG - tS));
  const shove = pulse(vIn, vG, T, sk);
  const wG = mul(qlog(qmul(qC, qinv(qS))), 1 / (tG - tS));
  //
  const qe = P('qe');
  const qE = along(Ar, ...qe);
  const em = P('em'),
    sep = P('sep', 0.17),
    two = P('two', 0);
  const leftAhead = dot(qrot(qE, [1, 0, 0]), af.axis) > 0 ? 1 : -1;
  const g6 = mad(g5, af.axis, sep);
  const cE = comFor(qE, em, two ? mix(g5, g6, 0.5) : g5);
  const c0 = add(mad(cW, Fr.f, -P('lead', N(0.18, 0.25, 0.3))), Fr.dir(0, 0.03, 0));
  const v0 = mul(Fr.f, 0.45 * N(0.75, 1, 1.15));
  const contacts = [
    { hand: R, t0: -0.3, t1: tS, p: gR, axis: axB, out: fw.n, release: 0.35 },
    {
      hand: Lh,
      t0: P('i2', tW - 0.15),
      t1: tS - P('oL', 0.12),
      p: gL,
      axis: axB,
      out: fw.n,
      reach: 0.42,
      release: 0.5,
    },
    {
      hand: cH,
      t0: tG,
      t1: 9,
      p: g5,
      axis: af.axis,
      out: af.n,
      reach: Math.min(0.65, (tG - tS) * 0.7),
      slip: 50,
      rollSpan: 90,
      room: 2,
    },
    ...(two
      ? [{ hand: oH, t0: tH, t1: 9, p: g6, axis: af.axis, out: af.n, reach: 0.6, slip: 50, rollSpan: 90, room: 2 }]
      : []),
  ];
  //
  const b1 = xf(xinv(fromCom(qE, cE)), g5);
  const shB = [cs * 0.215, 0.445, 0],
    d0 = sub(cb, shB),
    d1 = sub(b1, shB),
    dq = qfromto(norm(d0), norm(d1));
  const tau = P('tau', 1.1) * N(1.1, 1, 0.8),
    on = N(0.2, 0.15, 0.12);
  //
  const F = (x) => (x <= 0 ? 0 : 1 - (tau * Math.exp(-x / tau) - on * Math.exp(-x / on)) / (tau - on));
  const Fn = F(5.0 - tG),
    over = N(0, 0.06, 0.18) * P('over', 1);
  const ov = (x) => {
    const u = clamp(x / (5.0 - tG));
    return over * Math.sin(Math.PI * u) ** 2 * (1 - u) * 2.2;
  };
  const raw = (x) => {
    const e = F(x) / Fn,
      q = qmul(qexp(mul(qlog(qmul(qE, qinv(qC))), e + ov(x))), qC);
    const reach = lerp(len(d0), len(d1), e) + P('ext', 0.04) * N(0.5, 1, 1.5) * Math.sin(Math.PI * clamp(x / 0.9));
    const b = mad(shB, qrot(qslerp([0, 0, 0, 1], dq, e), norm(d0)), reach);
    return { q, c: comFor(q, b, g5) };
  };
  //
  const k1 = P('k1', 0.3) * N(1.1, 1, 0.85);
  const carry = (x) => x * Math.exp(-x / k1);
  const follow = (t) => {
    const x = Math.max(0, t - tG),
      r = raw(x),
      f = carry(x);
    return { c: mad(r.c, vG, f), q: qmul(qexp(mul(wG, f)), r.q) };
  };
  const tr = simulate({
    t0: -0.6,
    t1: 5.2,
    c: mad(c0, v0, -0.6),
    v: v0,
    q: q0,
    w: [0, 0, 0],
    contacts,
    phases: [
      { t0: -0.6, t1: 0, c: c0, v: v0, q: q0 },
      { t0: 0, t1: tW, c: cW, v: vIn, q: qW },
      { t0: tW, t1: tS, q: qS, w: wG, drive: (st, t, dt, u) => ({ a: shove.a(u) }) },
      { t0: tG, t1: 6, follow },
    ],
  });
  const C = cut2Cam(G, opt);
  if (opt.dry)
    return {
      tr,
      track: tr,
      contacts,
      g5,
      g6,
      c0,
      cW,
      cC,
      cE,
      qC,
      qE,
      tW,
      tS,
      tG,
      tH,
      Ar,
      vG,
      gL,
      gR,
      cH,
      oH,
      C,
      stroke: len(shove.dc),
      proposedCamera: C.cam,
      proposedSun: C.sun,
      K0: C.at(0),
      K1: C.at(1),
    };
  //
  const LK = [
    [
      -1,
      [
        [18, 44, 5],
        [26, 56, 5],
      ],
    ],
    [
      tW,
      [
        [24, 54, 5],
        [32, 62, 5],
      ],
    ],
    [
      tS + 0.15,
      [
        [10, 32, 3],
        [16, 42, 3],
      ],
    ],
    [
      tG - 0.2,
      [
        [16, 42, 3],
        [24, 54, 3],
      ],
    ],
    [
      tG + 0.8,
      P('l0', [
        [20, 42, 1],
        [23, 47, 1],
      ]),
    ],
    [
      tH + 0.2,
      P('l1', [
        [28, 52, 1],
        [32, 58, 1],
      ]),
    ],
    [
      5.2,
      P('l2', [
        [34, 60, 1],
        [39, 67, 1],
      ]),
    ],
  ];
  const LKs = [0, 1].map((s) => LK.map(([k, v]) => [k, v[s]]));
  const perf = perform(tr, {
    contacts,
    energy: clamp(E, 0.5, 1.3),
    hullR: G.R,
    clear: P('clear', 0.3),
    armFwd: 1,
    pitch: 0.35,
    splay: 0.12,
    toe: 0.05,
    legUp: -0.3,
    legFwd: 0.7,
    legMax: N(0.05, 0.07, 0.1),
    legK: 70,
    legD: 16,
    pelvis: (t) => [
      -0.06 -
        0.08 *
          keys(
            [
              [0, 0.3],
              [tW, 1],
              [tS + 0.2, 0],
              [tG + 0.8, 0.3],
              [5, 0.9],
            ],
            t,
          ),
      P('tw', 0) * smooth(tG, tH + 0.3, t),
      P('sd', 0) * smooth(tG, tH + 0.3, t),
    ],
    legs: (s, t) => {
      const k = keys(LKs[s], t);
      return legAt(s, lerp(18, k[0], ex(0.6, 1)), lerp(40, k[1], ex(0.6, 1)), k[2]);
    },
    free: (s, t) => {
      const sg = s ? -1 : 1;
      const back = smooth(tW, tS - 0.1, t) * (1 - smooth(tS - 0.1, tS + Math.min(0.8, (tG - tS) * 0.8), t));
      const out = s === cH ? [sg * 0.4, N(0.06, 0.06, 0.2), N(0.24, 0.24, 0.32)] : [sg * 0.4, 0.06, 0.24];
      if (s === cH)
        return {
          wrist: mix(P('la', [sg * 0.44, 0.66, 0.34]), out, back),
          ang: [lerp(-10, 8, back), 4, lerp(45, 30, back)],
          grip: lerp(0.15, 0.25, back),
          pole: [sg * 0.6, -0.4, -0.6],
        };
      const swg = smooth(tG, tG + 0.7, t);
      let w = mix([sg * 0.42, 0.26, 0.32], out, back);
      w = mix(w, P('fa', [sg * 0.5, 0.2, 0.28]), swg);
      w = mix(w, P('fb', [sg * 0.44, 0.26, 0.36]), smooth(tH, 5.4, t));
      return {
        wrist: w,
        ang: [6, 5, 35],
        grip: 0.3,
        pole: mix([sg * 0.8, -0.6, -0.3], P('fp', [sg * 0.8, -0.6, -0.3]), swg),
      };
    },
  });
  if (C.cam) {
    perf.proposedCamera = C.cam;
    perf.proposedSun = C.sun;
    if (C.focus) perf.proposedFocus = C.focus;
  }
  //
  perf.softContacts = [
    {
      tether: 'A',
      anchor: G.hull(fw.b[0] + P('tx', 0.2), (bar ? bar.from[1] : fw.th) - P('tth', 3), 0.1),
      keep: true,
      side: P('ts', -1),
      taut: false,
      slack: 0.3,
    },
  ];
  perf.events = [
    { t: 0, dur: tW, who: 'A', what: 'hauls in to the bar' },
    { t: tW, dur: tS - tW, who: 'A', what: 'shove' },
    { t: tS, dur: tG - tS, who: 'A', what: 'glide' },
    { t: tG, dur: tH - tG, who: 'A', what: 'catch and swing' },
    { t: tH, dur: 5 - tH, who: 'A', what: 'settle' },
  ];
  return perf;
}
/*                                                                                                                                           */
const CUT3_SUN = [0.814, -0.077, 0.576];
const SLOW = {
  //
  from: [-1.933, 0.55, -0.435],
  to: [-0.253, 0.648, -0.129],
  br: 0.434,
  both: 0,
  qc: [19, 31, 58],
  gl: [0, 3, 10],
  swing: [-14, -6, 5],
  steer: [0, 0, 4],
  tilt: -3,
  shift: [0, -0.1, -0.24],
  shiftT: [0.16, 0.04, 0.06],
  shift0: [-0.1, -0.22, 0.1],
  shiftT0: [0, 0.1, 0.15],
  bend: 4,
  show: 1,
  gk: { steady: 0.5 },
  lp: [-0.6, -0.6, 0.3],
  via: [-0.5, 0.32, 0.34],
  late: 0.15,
  lo: [0, 42],
  lg: [0, 40],
  le: [2, 44],
  off: [-12, 8],
  ab: 3,
  lift: 0.15,
  rise: [-0.03, 0.12],
  clear: 0.5,
  fa: {
    rest: [0.4, 0.32, 0.36],
    drift: [0.41, 0.22, 0.34],
    ready: [0.39, 0.3, 0.36],
    give: [0.42, 0.26, 0.34],
    end: [0.35, 0.26, 0.37],
    p0: [0.8, -0.6, -0.2],
    p1: [0.8, -0.6, -0.2],
  },
};
//
const PACE = {
  main: { v: 0.45, push: 1.2, stroke: 0.28, tG: 3.6, stop: 1.6, run: 0.35, roll: 24, reach: 1.3, rel: 1.1, turn: 1 },
  slower: {
    v: 0.25,
    push: 0,
    stroke: 0,
    tG: 3.6,
    stop: 1.5,
    run: 0.2,
    roll: 18,
    reach: 1.5,
    rel: 1.2,
    turn: 0.9,
    pose: { shiftT: [0.22, 0.04, 0.06], shiftT0: [0, 0.05, 0.07] },
  },
};
const paceOf = (E, opt) => PACE[opt.pace] || (E < 0.75 ? PACE.slower : PACE.main);
/*                                                                                            */
function flow(K, t) {
  const n = K.length;
  if (t <= K[0][0]) return K[0][1];
  if (t >= K[n - 1][0]) return K[n - 1][1];
  let i = 0;
  while (t > K[i + 1][0]) i++;
  const h = K[i + 1][0] - K[i][0],
    u = (t - K[i][0]) / h,
    u2 = u * u,
    u3 = u2 * u;
  const one = (g) => {
    const sl = (j) => (g(j + 1) - g(j)) / (K[j + 1][0] - K[j][0]);
    const m = (j) => {
      if (j <= 0 || j >= n - 1) return 0;
      const a = sl(j - 1),
        b = sl(j);
      return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
    };
    return (
      (2 * u3 - 3 * u2 + 1) * g(i) +
      (u3 - 2 * u2 + u) * h * m(i) +
      (-2 * u3 + 3 * u2) * g(i + 1) +
      (u3 - u2) * h * m(i + 1)
    );
  };
  return typeof K[0][1] === 'number' ? one((j) => K[j][1]) : K[0][1].map((_, c) => one((j) => K[j][1][c]));
}
/*
 */
function ramp(dist) {
  const n = 400;
  const build = (g) => {
    const S = [0],
      Dd = [0];
    for (let i = 0; i < n; i++) S.push(S[i] + Math.sin(Math.PI * ((i + 0.5) / n) ** g) ** 0.8);
    for (let i = 0; i <= n; i++) S[i] /= S[n];
    for (let i = 0; i < n; i++) Dd.push(Dd[i] + (S[i] + S[i + 1]) / 2 / n);
    return { S, Dd };
  };
  let lo = 0.3,
    hi = 3;
  for (let k = 0; k < 16; k++) {
    const g = (lo + hi) / 2;
    if (build(g).Dd[n] > dist) lo = g;
    else hi = g;
  }
  const { S, Dd } = build((lo + hi) / 2),
    at = (A, u) => {
      const x = clamp(u) * n,
        i = Math.min(n - 1, Math.floor(x));
      return lerp(A[i], A[i + 1], x - i);
    };
  return { s: (u) => at(S, u), d: (u) => at(Dd, u) + Math.max(0, u - 1), total: Dd[n] };
}
/*                                                                                                                   */
function levelTurn(m0, m1, a = 0.3, b = 0.45) {
  const n = 240,
    I = [0],
    ss = (x) => {
      x = clamp(x);
      return x * x * (3 - 2 * x);
    };
  const rate = (u, k) => (u < a ? lerp(m0, k, ss(u / a)) : u > 1 - b ? lerp(k, m1, ss((u - 1 + b) / b)) : k);
  const area = (k) => {
    let s = 0;
    for (let i = 0; i < n; i++) s += rate((i + 0.5) / n, k) / n;
    return s;
  };
  const k = (1 - area(0)) / (area(1) - area(0));
  for (let i = 0; i < n; i++) I.push(I[i] + rate((i + 0.5) / n, k) / n);
  return (u) => {
    const x = clamp(u) * n,
      i = Math.min(n - 1, Math.floor(x));
    return lerp(I[i], I[i + 1], x - i);
  };
}
/*                                                                                              */
function slowCam(G, opt, dur, map) {
  const C0 = cut2Cam(G, { sun: opt.sun || CUT3_SUN });
  if (opt.cam !== undefined) return cut2Cam(G, { ...opt, sun: opt.sun || CUT3_SUN });
  const sh = opt.shift || SLOW.shift || [0, 0, 0],
    shT = opt.shiftT || SLOW.shiftT || [0, 0, 0],
    sh0 = opt.shift0 || [0, 0, 0],
    shT0 = opt.shiftT0 || [0, 0, 0],
    tilt = (opt.tilt || 0) * D2R;
  //
  const K0 = C0.cam.keys,
    cr = (key, x) => {
      const f = clamp(x * 2, 0, 10),
        i = Math.min(9, Math.floor(f)),
        u = f - i,
        g = (j) => K0[clamp(j, 0, 10)][key];
      const p0 = g(i - 1),
        p1 = g(i),
        p2 = g(i + 1),
        p3 = g(i + 2);
      return p1.map(
        (_, c) =>
          0.5 *
          (2 * p1[c] +
            (p2[c] - p0[c]) * u +
            (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * u * u +
            (3 * p1[c] - p0[c] - 3 * p2[c] + p3[c]) * u * u * u),
      );
    };
  //
  const n = map.length,
    sl = (i) => (map[i + 1][1] - map[i][1]) / (map[i + 1][0] - map[i][0]);
  const m = map.map((_, i) =>
    i === 0 ? sl(0) * 0.7 : i === n - 1 ? sl(n - 2) * 0.5 : (2 * sl(i - 1) * sl(i)) / (sl(i - 1) + sl(i)),
  );
  const old = (t) => {
    let i = 0;
    while (i < n - 2 && t > map[i + 1][0]) i++;
    const h = map[i + 1][0] - map[i][0],
      u = clamp((t - map[i][0]) / h),
      u2 = u * u,
      u3 = u2 * u;
    return (
      (2 * u3 - 3 * u2 + 1) * map[i][1] +
      (u3 - 2 * u2 + u) * h * m[i] +
      (3 * u2 - 2 * u3) * map[i + 1][1] +
      (u3 - u2) * h * m[i + 1]
    );
  };
  const r3 = (v) => v.map((x) => +x.toFixed(3));
  const at = (u) => {
    const x = old(clamp(u) * dur),
      e = smooth(2, 4.5, x),
      e0 = 1 - smooth(0.3, 2.0, x);
    const position = add(add(cr('position', x), mul(sh, e)), mul(sh0, e0)),
      target = add(add(cr('target', x), mul(shT, e)), mul(shT0, e0));
    return {
      position,
      target,
      up: tilt ? qrot(qaxis(norm(sub(target, position)), tilt * smooth(1, 4, x)), K0[0].up) : K0[0].up,
      fov: K0[0].fov,
    };
  };
  const keys = [];
  for (let i = 0; i <= dur * 4; i++) {
    const k = at(i / (dur * 4));
    keys.push({
      t: i / 4,
      position: r3(k.position),
      target: r3(k.target),
      up: k.up.map((x) => +x.toFixed(4)),
      fov: k.fov,
    });
  }
  return { cam: { ease: 'linear', keys }, at, sun: C0.sun, focus: C0.focus };
}
/*                          */
const wander = (t, f, ph) => 0.65 * Math.sin(t * f + ph) + 0.35 * Math.sin(t * f * 1.73 + ph * 2.1);

function traverse9(G, E = 1, opt = {}) {
  const fw = G.rails.fwd,
    af = G.rails.aft,
    bar = G.rails.push;
  const pace = paceOf(E, opt),
    Q = { ...SLOW, ...(pace.pose || {}), ...opt };
  const P = (k, v) => Q[k] ?? v;
  const dur = P('dur', G.ctx?.duration || 7),
    k7 = dur / 7;
  const dx = fw.b[0] - 10.6,
    atA = (x) => mad(af.a, af.axis, af.a[0] - x - dx);
  const Fr = frameAt(G, fw.b, fw.th),
    Ar = frameAt(G, atA(8.8), af.th);
  const R = 1,
    Lh = 0;
  const vg = P('v', pace.v),
    Tp = pace.push * k7,
    Tb = P('stop', pace.stop * k7),
    pushed = Tp > 0;
  //
  const gL = bar ? mix(bar.a, bar.b, P('bl', 0.8)) : fw.at(fw.b[0] + 0.12),
    gR = bar ? mix(bar.a, bar.b, P('br', 0.15)) : fw.at(fw.b[0] + 0.3),
    axB = bar ? bar.axis : fw.axis;
  const g5 = atA(P('x5', 9.0)),
    g6 = mad(g5, af.axis, 0.3);
  const qc = P('qc'),
    qC = along(Ar, ...qc),
    G5 = frameAt(G, g5, af.th),
    c0w = G5.P(...P('from')),
    cTw = G5.P(...P('to'));
  const cC = P('cb')
    ? comFor(qC, P('cb'), g5)
    : mad(cTw, norm(sub(cTw, c0w)), -P('run', pace.run) - (pushed ? 0 : P('back', 0.06)));
  //
  const tW = 0,
    tS = pushed ? Tp : -10,
    tG = P('tG', pace.tG * k7),
    tA0 = pushed ? tS : 0;
  const up = pushed ? ramp(pace.stroke / (vg * pace.push)) : null,
    stroke = pushed ? vg * Tp * up.total : 0;
  const span = stroke + vg * (tG - tA0);
  //
  const aim = c0w;
  const go = norm(sub(cC, aim)),
    vG = mul(go, vg),
    c0 = mad(cC, go, -span);
  //
  const gl = P('gl', [0, 0, 10]),
    axG = norm(qlog(qmul(along(Ar, qc[0] + gl[0], qc[1] + gl[1], qc[2] + gl[2]), qinv(qC))));
  const spin = P('spin', P('roll', pace.roll) / (tG - tA0)) * D2R,
    wG = mul(axG, spin);
  const share = P('turn', pace.turn);
  //
  //
  const tq = norm(cross(sub(cC, g5), go));
  const dn = ramp(1 - P('run', pace.run) / (vg * pace.stop)),
    run = vg * Tb * (1 - dn.total),
    cE = mad(cC, go, run);
  const D = dur - tG,
    sw = P('swing', [0, -13, 0]),
    st = P('steer', [0, 0, 0]);
  const q1 = along(Ar, qc[0] + sw[0] * share, qc[1] + sw[1] * share, qc[2] + sw[2] * share);
  const q2 = along(
    Ar,
    qc[0] + (sw[0] + st[0]) * share,
    qc[1] + (sw[1] + st[1]) * share,
    qc[2] + (sw[2] + st[2]) * share,
  );
  const rv1 = qlog(qmul(q1, qinv(qC))),
    rv2 = qlog(qmul(q2, qinv(q1)));
  const T1 = Math.min(D, P('T1', 3.0) * k7),
    t2 = P('t2', 1.0) * k7;
  const turned = levelTurn(0, 0.1, 0.25, 0.65),
    steered = levelTurn(0, P('m1', 0.4), 0.45, 0.5);
  //
  const carry = P('carry', 0.9),
    fade = ramp(0.55);
  const qAt = (x) => {
    const c = carry * (x / carry - fade.d(x / carry));
    return qmul(
      qexp(mul(wG, c)),
      qmul(qexp(mul(rv2, steered((x - t2) / (D - t2)))), qmul(qexp(mul(rv1, turned(x / T1))), qC)),
    );
  };
  const qE = qAt(D);
  const drift = (t) => ({ c: mad(cC, vG, t - tG), q: qmul(qexp(mul(wG, t - tG)), qC) });
  const S0 = drift(tS),
    q0 = pushed ? qmul(qexp(mul(wG, -stroke / vg)), S0.q) : drift(0).q;
  const at = (t) => {
    if (pushed && t < tS) {
      const s = vg * Tp * up.d(t / Tp);
      return { c: mad(c0, go, s), q: qmul(qexp(mul(wG, s / vg)), q0) };
    }
    if (t < tG) return drift(t);
    const x = t - tG;
    return { c: mad(cC, go, vg * Tb * (x / Tb - dn.d(x / Tb))), q: qAt(x) };
  };
  const t0 = -0.5,
    S = [];
  for (let i = 0, N = Math.ceil((dur + 0.2 - t0) * 120); i <= N; i++) {
    const t = t0 + i / 120,
      a = at(t),
      p = at(t - 1 / 240),
      q = at(t + 1 / 240),
      p2 = at(t - 1 / 60),
      q2 = at(t + 1 / 60);
    S.push({
      t,
      c: a.c,
      q: a.q,
      v: mul(sub(q.c, p.c), 120),
      w: mul(qlog(qmul(q.q, qinv(p.q))), 120),
      a: mul(add(sub(q2.c, a.c), sub(p2.c, a.c)), 3600),
      held: t < tS || t >= tG ? 1 : 0,
    });
  }
  const tr = track(S, t0);
  const tH = tG + Tb;
  const map = (
    pushed
      ? P('map', [
          [0, 0.3],
          [1.2, 0.95],
          [3.6, 2.2],
          [7, 5],
        ])
      : P('map2', [
          [0, 1.35],
          [3.6, 2.25],
          [7, 5],
        ])
  ).map(([t, o]) => [t * k7, o]);
  const C = slowCam(
    G,
    { ...opt, shift: P('shift'), shiftT: P('shiftT'), shift0: P('shift0'), shiftT0: P('shiftT0'), tilt: P('tilt') },
    dur,
    map,
  );
  const see = { eye: C.at(1).position, show: P('show', 2) };
  const contacts = [
    ...(pushed
      ? [
          {
            hand: R,
            t0: t0 - 0.2,
            t1: tS,
            p: gR,
            axis: axB,
            out: fw.n,
            release: pace.rel,
            room: 2,
            rollSpan: 80,
            lim: 1,
          },
          ...(P('both', 1)
            ? [
                {
                  hand: Lh,
                  t0: t0 - 0.2,
                  t1: tS - P('oL', 0.4),
                  p: gL,
                  axis: axB,
                  out: fw.n,
                  release: pace.rel * 1.2,
                  room: 2,
                  rollSpan: 80,
                  lim: 1,
                },
              ]
            : []),
        ]
      : []),
    {
      hand: R,
      t0: tG,
      t1: dur + 4,
      p: g5,
      axis: af.axis,
      out: af.n,
      reach: pace.reach,
      slip: 50,
      rollSpan: 90,
      room: 2,
      lim: 1,
      ...see,
      bend: P('bend', 0),
      ...(P('pole') ? { pole: P('pole'), swivel: P('swivel', 20), ...(P('gk') || {}) } : {}),
      ...(pushed
        ? {
            via: P('via', [-0.42, 0.32, 0.36]),
            ease: (u) => {
              const c = P('late', 0.25);
              return smooth(0, 1, u) * (1 - c) + c * smooth(0.3, 1, u);
            },
          }
        : {}),
    },
  ];
  if (opt.dry)
    return {
      tr,
      track: tr,
      contacts,
      g5,
      g6,
      c0,
      cW: c0,
      cC,
      cE,
      cF: cE,
      qC,
      qE,
      tW,
      tS,
      tG,
      tH,
      Ar,
      vG,
      gL,
      gR,
      C,
      dur,
      span,
      pushed,
      stroke,
      run,
      Tb,
      tq,
      go,
      wG,
      rv1,
      proposedCamera: C.cam,
      proposedSun: C.sun,
    };
  //
  const lg = P('lg', [0, 40]),
    le = P('le', [4, 42]),
    lo = P('lo', [0, 40]),
    tA = pushed ? tS : 0;
  const LK = [
    ...(pushed
      ? [
          [0, lo],
          [tS + 1.0, lg],
        ]
      : [[-1, lg]]),
    [tG + 0.3, [lg[0] + 1, lg[1] + 2]],
    [tG + 2.0, [le[0] + 3, le[1] + 8]],
    [dur + 1.2, [le[0] - 1, le[1] - 2]],
  ];
  const off = P('off', [-5, -10]),
    tw = P('tw', [0, 0]);
  const late = (t) => smooth(tG, dur + 0.5, t);
  //
  const lagAt = (t) => mul(qrot(qinv(tr.at(t).q), tr.at(t - 0.35).w), -P('lag', 0.6));
  //
  const trailAt = (t, k) => {
    const now = tr.at(t),
      then = tr.at(t - k);
    return qrot(qinv(now.q), mul(sub(then.v, now.v), P('trail', 0.25)));
  };
  //
  const upAt = (t) => qrot(qinv(tr.at(t).q), Ar.n);
  const liftAt = (t) => {
    const u = norm(reject(upAt(t), [0, 1, 0])),
      a =
        P('lift', 0.2) *
        (1 -
          0.2 *
            flow(
              [
                [tA - 0.5, pushed ? 0.8 : 0],
                [tA + 1.2, 0],
                [tG, 0.1],
                [tG + 1.5, 1],
                [dur + 0.8, 0.5],
              ],
              t,
            ));
    return mul(cross([0, -1, 0], u), a);
  };
  //
  const FA = P('fa');
  const fk = [
    [pushed ? -0.2 : tA - 0.3, pushed ? FA.rest : FA.drift],
    [tA + (pushed ? 0.4 : 1.2), FA.drift],
    [tG - 0.1, FA.ready],
    [tG + 1.4, FA.give],
    [dur + 0.6, FA.end],
  ];
  const pk = [
    [tG, FA.p0],
    [dur + 0.5, FA.p1],
  ];
  const perf = perform(tr, {
    contacts,
    energy: 1,
    end: dur,
    calm: true,
    gripT: 3,
    hullR: G.R,
    clear: P('clear', 0.36),
    legBack: -0.75,
    arch: 0.3,
    side: 0.3,
    pitch: 0.45,
    splay: P('splay', 0.15),
    toe: 0.06,
    legUp: -0.3,
    legFwd: 0.7,
    legIn: -0.2,
    legMax: 0.1,
    legK: 10,
    legD: 5.5,
    armK: 20,
    armD: 8,
    pelK: 16,
    pelD: 7.5,
    pelvis: (t) =>
      add(
        add(liftAt(t), [
          0.015 * wander(t, 0.9, 1),
          lerp(tw[0], tw[1], late(t)) + 0.03 * wander(t, 0.7, 2),
          0.02 * wander(t, 0.8, 4),
        ]),
        lagAt(t),
      ),
    legs: (s, t) => {
      const k = flow(LK, t - 0.3 * s),
        o = s ? 0 : 1,
        u = norm(reject(upAt(t), [0, 1, 0]));
      const a = add(
        legAt(
          s,
          Math.max(-10, k[0] - off[0] * o + 3 * wander(t, 0.8, s * 2.3)),
          clamp(k[1] - off[1] * o + 5 * wander(t, 1.0, s * 1.7 + 1), 18, 95),
          P('ab', 3) + 1.5 * wander(t, 0.6, s * 3),
        ),
        trailAt(t, 0.4 + 0.1 * s),
      );
      return mad(a, u, P('rise', [0, 0.12])[s]);
    },
    free: (s, t) => {
      const wob = [0.015 * wander(t, 1.1, s), 0.02 * wander(t, 0.9, s + 2), 0.015 * wander(t, 1.3, s + 4)];
      if (s === R)
        return {
          wrist: add(mix(P('la0', [-0.38, 0.3, 0.42]), P('la', [-0.42, 0.42, 0.46]), smooth(0, tG - 1, t)), wob),
          ang: [-4, 4, 45],
          grip: 0.25,
          pole: P('lp', [-0.8, -0.6, -0.1]),
        };
      return {
        wrist: add(add(flow(fk, t), wob), mul(trailAt(t, 0.35), 0.4)),
        ang: mix([8, 4, 40], FA.ang || [8, 4, 40], late(t)),
        grip: lerp(0.32, FA.grip ?? 0.38, late(t)),
        pole: flow(pk, t),
      };
    },
  });
  if (C.cam) {
    perf.proposedCamera = C.cam;
    perf.proposedSun = C.sun;
    if (C.focus) perf.proposedFocus = C.focus;
  }
  //
  const hook = bar ? mix(bar.a, bar.b, P('tb', 0.92)) : fw.at(fw.b[0] + 0.1),
    ts = P('ts', -1);
  const bw = P('bow', [0, -1, -0.2]),
    bow = norm(Ar.dir(...bw));
  perf.anchor = hook;
  perf.softContacts = [
    {
      tether: 'A',
      anchor: hook,
      local: true,
      fixed: true,
      keep: true,
      side: ts,
      taut: false,
      bow,
      width: 0.032,
      solve: {
        reel: { spare: 0.08, share: 0.06, minLength: 0.6, rate: 0.4, tau: 0.6, cap: 0.7 },
        lag: 0.7,
        lagMax: 0.12,
        lagW: 2.5,
      },
      ...P('teth', {}),
    },
  ];
  //
  const ring = [ts * DIM.ring[0], DIM.ring[1], DIM.ring[2]];
  const lead = (t) => {
    const e = norm(sub(xf(perf.sample(t).T, ring), hook));
    return add(hook, norm(mad(e, norm(reject(bow, e)), 0.5)));
  };
  //
  const bb = P('bbow', [0.7, -0.5, 0.3]);
  perf.lineFor = {
    B: {
      tether: 'B',
      anchor: atA(P('bx', 7.6)),
      local: true,
      width: 0.032,
      fixed: true,
      keep: true,
      side: P('bs', 1),
      taut: false,
      bow: norm(Ar.dir(...bb)),
      ...P('bteth', {}),
    },
  };
  perf.props = [() => reelProp('astro.reel', hook, axB, fw.n, lead)];
  perf.events = [
    ...(pushed ? [{ t: 0, dur: tS, who: 'A', what: 'pulls off the bar' }] : []),
    { t: tA, dur: tG - tA, who: 'A', what: 'glide' },
    { t: tG, dur: tH - tG, who: 'A', what: 'takes the rail and slows' },
    { t: tH, dur: dur - tH, who: 'A', what: P('what', 'legs rise and settle about the grip') },
  ];
  return perf;
}
/*                                                                                     */
const CRUISE = {
  att: [-35, 19.6, 56],
  b: [-0.7, 0.33, 0.34],
  one: 1,
  x0: 13.4,
  v: 0.2,
  hold: 1.1,
  first: 1.1,
  gap: 2.5,
  sway: 4,
};
function cruise9(G, E = 1, opt = {}) {
  const fw = G.rails.fwd,
    Fr = frameAt(G, fw.b, fw.th),
    Q = { ...CRUISE, ...opt },
    P = (k, v) => Q[k] ?? v;
  const dur = P('dur', (G.shot === 'wide' && G.ctx?.duration) || 5),
    k5 = dur / 5;
  const slow = paceOf(E, opt) === PACE.slower,
    v = Q.v * (slow ? 0.67 : 1);
  const dx = fw.b[0] - 10.6,
    x0 = Q.x0 + dx - (slow ? 0.5 * (Q.v - v) * dur : 0);
  const gap = Q.gap * k5,
    hold = Q.hold * k5,
    first = Q.first * k5,
    sw = Q.sway * (slow ? 0.67 : 1);
  //
  const one = Q.one ?? null,
    handOf = (i) => one ?? (((i % 2) + 2) % 2) ^ (Q.flip || 0),
    tOn = (i) => first + i * gap;
  //
  const lean = (t) => {
    let s = 0;
    for (let i = -2; i < 6; i++)
      s += (one != null ? (i % 2 ? 1 : -1) : handOf(i) ? 1 : -1) * smooth(tOn(i), tOn(i) + hold, t);
    return s;
  };
  const att = (t) => {
    const l = lean(t);
    return along(Fr, Q.att[0] + 0.5 * sw * l, Q.att[1], Q.att[2] + sw * l);
  };
  const qM = along(Fr, ...Q.att),
    ref = fw.at(x0),
    cM = comFor(qM, Q.b, ref);
  const cAt = (t) => mad(cM, Fr.f, v * t - (x0 - cM[0]));
  const t0 = -1.5,
    S = [];
  const contacts = [];
  for (let i = -1; tOn(i) < dur + 2.5; i++) {
    const s = handOf(i),
      tm = tOn(i) + hold / 2,
      c = cAt(tm),
      T = fromCom(att(tm), c);
    const want = xf(T, [Q.b[0], Q.b[1] + (s && one == null ? P('dyR', 0) : 0), Q.b[2]]);
    contacts.push({
      hand: s,
      t0: tOn(i),
      t1: tOn(i) + hold,
      p: fw.at(want[0]),
      axis: fw.axis,
      out: fw.n,
      reach: 1.5,
      release: 1.3,
      room: 2,
      lim: 1,
      slip: 40,
      rollSpan: 80,
      via: P(
        'via' + s,
        one != null ? [Q.b[0] + (s ? -0.06 : 0.06), Q.b[1], Q.b[2] - 0.1] : [(s ? -1 : 1) * 0.36, 0.42, 0.36],
      ),
    });
  }
  for (let i = 0, N = Math.ceil((dur + 2.6 - t0) * 120); i <= N; i++) {
    const t = t0 + i / 120,
      q = att(t);
    S.push({
      t,
      c: cAt(t),
      q,
      v: mul(Fr.f, v),
      w: mul(qlog(qmul(att(t + 1 / 120), qinv(att(t - 1 / 120)))), 60),
      a: [0, 0, 0],
      held: contacts.some((k) => t >= k.t0 && t < k.t1) ? 1 : 0,
    });
  }
  const tr = track(S, t0);
  if (opt.dry) return { tr, track: tr, contacts, dur, v };
  const live = contacts.filter((k) => k.t1 > t0 + 0.1 && k.t0 < dur + 2.5);
  const perf = perform(tr, {
    contacts: live,
    energy: 1,
    end: dur,
    calm: true,
    through: 4.5,
    gripT: 3,
    hullR: G.R,
    clear: 0.4,
    pitch: 0.3,
    splay: 0.12,
    toe: 0.06,
    legMax: 0.08,
    legK: 10,
    legD: 5.5,
    armK: 20,
    armD: 8,
    pelK: 16,
    pelD: 7.5,
    legs: (s, t) => {
      const ph = Math.sin((Math.PI * (t - first)) / gap + s * 2.4);
      return legAt(s, 12 + 7 * s + 4 * ph, 30 + 10 * s + 6 * ph, 3 + 2 * s);
    },
    pelvis: (t) => [-0.06 + 0.02 * wander(t, 0.9, 1), 0.08 * lean(t - 0.4), 0.02 * wander(t, 0.7, 3)],
    free: (s, t) => ({
      wrist: [(s ? -1 : 1) * 0.38, 0.3 + 0.06 * Math.sin((Math.PI * t) / gap), 0.38 + 0.02 * wander(t, 1, s)],
      ang: [-6, 4, 40],
      grip: 0.25,
      pole: [(s ? -1 : 1) * 0.7, -0.6, -0.4],
    }),
  });
  perf.events = contacts
    .filter((k) => k.t1 > 0 && k.t0 < dur)
    .map((k) => ({
      t: Math.max(0, k.t0),
      dur: Math.min(dur, k.t1) - Math.max(0, k.t0),
      who: 'A',
      what: 'pulls along the rail',
    }));
  return perf;
}

/*                                                               */
function legPose(s, k, bias = 0) {
  const sg = s ? -1 : 1,
    o = s ? 1 : 0,
    up = Math.max(0, k),
    dn = Math.max(0, -k);
  return [
    sg * (0.19 + 0.05 * up),
    -0.8 + 0.05 * o + 0.2 * up - 0.05 * dn,
    -0.02 + 0.1 * o + 0.28 * up - 0.16 * dn + bias,
  ];
}

//
/*                                                                                                   */
export function cruise(G, E = 1, opt = {}) {
  return /^drop-[678]$/.test(opt?.variant || '') ? cruise8(G, E) : cruise9(G, E, opt || {});
}
function cruise8(G, E = 1) {
  const fw = G.rails.fwd,
    Fr = frameAt(G, fw.b, fw.th),
    ex = (a, b) => lerp(a, b, E);
  //
  const vary = [1.0, 1.0, 1.08, 0.96, 1.04];
  const stride = 0.38,
    n = 5;
  const handOf = (i) => (i % 2 ? 0 : 1);
  const att = (i) => along(Fr, -3 + (handOf(i) ? 5 : -5) * E, 4, 14 + (handOf(i) ? 9 : -9) * ex(0.4, 1));
  const S = [-2.65],
    Tm = [-0.8];
  for (let i = 0; i < n; i++) {
    S.push(S[i] + stride * vary[i]);
    Tm.push(Tm[i] + 1.2 * (0.4 + 0.6 * vary[(i + 2) % 5]));
  }
  const onF = (s) => fw.at(fw.b[0] - s);
  const at = (i) => comFor(att(i), [(handOf(i) ? -1 : 1) * 0.27, 0.6, 0.54], onF(S[i]));
  const contacts = [],
    phases = [];
  const share = 0.5;
  let v = mul(sub(at(1), at(0)), 0.6 / (Tm[1] - Tm[0]));
  const v00 = v;
  for (let i = 0; i < n; i++) {
    const t0 = Tm[i],
      T = Tm[i + 1] - t0,
      tp = T * share,
      d = sub(at(i + 1), at(i));
    const k = pulse([0, 0, 0], [1, 0, 0], tp).dc[0];
    let vp = mul(sub(d, mul(v, tp - k)), 1 / (k + T - tp));
    const P = pulse(v, vp, tp);
    contacts.push({
      hand: handOf(i),
      t0: t0 - 0.06,
      t1: i === n - 1 ? 5.5 : t0 + tp + 0.08,
      p: onF(S[i]),
      axis: fw.axis,
      out: fw.n,
      reach: 0.55,
      release: 0.5,
      arc: 0.16,
    });
    phases.push({ t0, t1: t0 + tp, q: att(i + 1), drive: (st, t, dt, u) => ({ a: P.a(u) }) });
    v = vp;
  }
  const tr = simulate({ t0: Tm[0], t1: 5.2, c: at(0), v: v00, q: att(0), contacts, phases });
  const beat = (t) => {
    let i = 0;
    while (i < n - 1 && t >= Tm[i + 1]) i++;
    return { i, u: clamp((t - Tm[i]) / (Tm[i + 1] - Tm[i])) };
  };
  return perform(tr, {
    contacts,
    energy: E,
    hullR: G.R,
    clear: 0.42,
    pitch: 0.35,
    legMax: 0.1,
    legK: 50,
    legD: 12,
    legs: (s, t) => {
      const { i, u } = beat(t);
      const k = Math.min(1.3, ex(0.4, 1)) * Math.sin(Math.PI * clamp((u - 0.05) / 0.9)) * ((i + s) % 2 ? 1 : 0.4);
      return legAt(s, 8 + 8 * k + 5 * s, 26 + 14 * k + 8 * s, 4);
    },
    pelvis: (t) => {
      const { i, u } = beat(t);
      return [-0.04, 0.12 * Math.cos(Math.PI * (i + u)) * E * (1 - smooth(Tm[n] - 0.5, Tm[n] + 0.5, t)), 0];
    },
    free: (s) => ({
      wrist: [(s ? -1 : 1) * 0.5, 0.32, 0.26],
      ang: [-6, 4, 40],
      grip: 0.25,
      pole: [(s ? -1 : 1) * 0.7, -0.6, -0.4],
    }),
  });
}

//
function stance(G) {
  const f = G.L.foot,
    bay = G.L.bay;
  const n = G.normal(f.th),
    base = G.hull(f.x, f.th, f.h);
  const toBay = norm(reject(sub(G.hull(bay.x, bay.th, f.h), base), n));
  return { n, base, toBay };
}
/*                                                                                            */
function standAt(S, face, yaw, lean, crouch) {
  const fw = qrot(qaxis(S.n, yaw), face);
  const up = norm(add(mul(S.n, Math.cos(lean)), mul(fw, Math.sin(lean))));
  const q = qlook(fw, up);
  const hip = mad(mad(S.base, S.n, 0.98 - 0.16 * crouch), fw, lean * 0.35 - 0.1 * crouch);
  return { q, c: add(hip, qrot(q, DIM.com)) };
}
function boots(S, face) {
  const X = cross(S.n, face);
  return (s) => {
    const sg = s ? -1 : 1,
      q = qmul(qlook(face, S.n), qaxis([0, 1, 0], sg * 0.15));
    return { ankle: mad(mad(S.base, X, sg * 0.15), S.n, 0.12), q, pole: add(face, mul(X, sg * 0.35)) };
  };
}

export function worker(G, E = 1) {
  const S = stance(G),
    ex = (a, b) => lerp(a, b, E);
  const P = (yaw, lean, cr) => standAt(S, S.toBay, yaw, lean, cr);
  const k0 = P(0.1, 0.55, 0.5),
    k1 = P(0.12, 0.6, 0.55),
    k2 = P(0.1, 0.55 - 0.06 * E, 0.5),
    k3 = P(-0.25 * ex(0.5, 1), 0.55, 0.45),
    k4 = P(-0.25 * ex(0.5, 1), 0.6, 0.55);
  const contacts = [{ hand: 2, t0: -9, t1: 99, p: S.base }];
  const tr = simulate({
    t0: -0.5,
    t1: 5.2,
    c: k0.c,
    q: k0.q,
    contacts,
    phases: [
      { t0: 0, t1: 0.6, ...k1 },
      { t0: 2.2, t1: 2.4, ...k2, shape: 'hit' },
      { t0: 2.4, t1: 3.0, ...k0 },
      { t0: 3.0, t1: 3.9, ...k3 },
      { t0: 3.9, t1: 4.4, ...k4 },
    ],
  });
  const push = (t) =>
    keys(
      [
        [0, 0],
        [0.6, 1],
        [2.2, 1],
        [2.35, 0.5],
        [3.0, 0.2],
        [3.9, 0.3],
        [4.4, 1],
      ],
      t,
    );
  const buzz = (t) => ((t > 0.7 && t < 2.2) || t > 4.5 ? Math.sin(t * 70) * 0.003 * E : 0);
  return perform(tr, {
    contacts,
    energy: E,
    feet: boots(S, S.toBay),
    pelvis: (t) => [-0.2, 0, 0],
    free: (s, t) =>
      s
        ? {
            wrist: [lerp(-0.25, -0.14, push(t)), 0.22 + buzz(t), lerp(0.36, 0.48, push(t))],
            dir: [0.2, 0.1, 1],
            back: [-1, 0.3, 0],
            grip: 0.95,
            stiff: true,
            hold: 'tool',
          }
        : {
            wrist: [0.26, 0.3, lerp(0.4, 0.47, push(t))],
            dir: [-0.1, 0.6, 0.8],
            back: [0.2, 0.7, -0.7],
            grip: 0.7,
            stiff: true,
          },
  });
}

//
export function aboard(G, E = 1, shift = 0) {
  const h = G.L.hatch,
    sill = G.rails.sill,
    ex = (a, b) => lerp(a, b, E);
  const n = G.normal(h.th),
    toSill = norm(reject(sub(sill.at(h.x), G.hull(h.x, h.th, sill.h)), n));
  const g = sill.at(h.x - 0.25);
  const att = (lean, yaw) => {
    const f = qrot(qaxis(n, yaw), toSill);
    return qlook(f, norm(add(mul(n, Math.cos(lean)), mul(f, Math.sin(lean)))));
  };
  const q0 = att(0.1, 0),
    q1 = att(0.45, 0.1),
    q2 = att(0.55, -0.35 * ex(0.4, 1)),
    q3 = att(0.3, -0.1);
  const c1 = comFor(q1, [0.25, 0.3, 0.42], g),
    c2 = comFor(q2, [0.3, 0.3, 0.4], g),
    c0 = comFor(q0, [0.25, 0.62, 0.4], g),
    c3 = mix(c1, c0, 0.6);
  const contacts = [
    { hand: 0, t0: -9, t1: 99, p: g, axis: sill.axis, out: sill.n },
    { hand: 2, t0: -9, t1: 99, p: c0 },
  ];
  const o = shift;
  const tr = simulate({
    t0: -0.5,
    t1: 5.2,
    c: c0,
    q: q0,
    contacts,
    phases: [
      { t0: 0.2 + o, t1: 1.4 + o, c: c1, q: q1 },
      { t0: 1.4 + o, t1: 2.4 + o, c: c2, q: q2 },
      { t0: 3.4, t1: 4.9, c: c3, q: q3 },
    ],
  });
  const reach = (t) =>
    keys(
      [
        [0, 0],
        [1.3 + o, 0],
        [2.3 + o, 1],
        [2.9, 1],
        [3.0, 0.8],
        [3.2, 0.95],
        [3.8, 0.1],
      ],
      t,
    );
  const perf = perform(tr, {
    contacts,
    energy: E,
    legs: (s, t) => legPose(s, 0.3),
    free: (s, t) => {
      const r = reach(t) * ex(0.6, 1);
      return {
        wrist: mix([-0.25, 0.2, 0.36], [-0.3, 0.5, 0.5], r),
        dir: [-0.2, 0.3, 1],
        back: [-0.6, 0.8, 0],
        grip: t < 2.9 ? 0.95 : 0.25,
        hold: t < 2.9 ? 'strap' : null,
        on: 'tool',
      };
    },
  });
  perf.softContacts = [
    { bag: 'tool', type: 'tool', kind: 'hold', who: 'C', hands: 'R', t0: 0, t1: 2.9, keepOut: false, auto2: true },
    { bag: 'tool', kind: 'stow', t0: 2.9, drift: 1, auto2: true },
    { tether: 'rail', from: 'tool', anchor: sill.at(h.x + 0.3), slack: 0.3, toRail: true },
  ];
  return perf;
}

//
export function handoff(G, E = 1) {
  const ex = (a, b) => lerp(a, b, E);
  const S = stance(G),
    af = G.rails.aft;
  const size = G.L.bag?.size || [0.6, 0.45, 0.4],
    mass = G.L.bag?.mass || 60;
  const half = size[2] / 2;
  const tDraw = 0.7,
    tGather = 1.1,
    tRel = 1.9,
    tCatch = 2.1,
    tChest = 2.45,
    tStop = 3.4;
  //
  const anchor = af.at(af.a[0] - 0.15);
  const nA = af.n;
  //
  const face = norm(reject(add(mul(S.toBay, -1), mul(norm(reject(sub(anchor, S.base), S.n)), 0.5)), S.n));
  const cA0 = mad(mad(S.base, S.n, 1.35), face, 1.75);
  const kB0 = standAt(S, face, 0.5, 0.45, 0.5),
    kB1 = standAt(S, face, 0.1, 0.3, 0.5),
    kB2 = standAt(S, face, 0, 0.22, 0.85),
    kB3 = standAt(S, face, 0, 0.42, 0.25),
    kB4 = standAt(S, face, 0, 0.42 - 0.06 * ex(0.5, 1), 0.3),
    kB5 = standAt(S, face, 0, 0.36, 0.4);
  const cB = [{ hand: 2, t0: -9, t1: 99, p: S.base }];
  const trB = simulate({
    t0: -0.5,
    t1: 5.2,
    c: kB0.c,
    q: kB0.q,
    contacts: cB,
    phases: [
      { t0: 0, t1: tDraw, ...kB1 },
      { t0: tDraw, t1: tGather, ...kB2 },
      { t0: tGather, t1: tRel, ...kB3, v: mul(face, 0.05) },
      { t0: tRel, t1: tRel + 0.35, ...kB4 },
      { t0: tRel + 0.35, t1: 3.2, ...kB5 },
    ],
  });
  const TB = (t) => {
    const s = trB.at(t);
    return fromCom(s.q, s.c);
  };
  const holdB = (t) =>
    half +
    0.28 +
    keys(
      [
        [0, 0.14],
        [tDraw, 0.1],
        [tGather, 0.04],
        [tRel, 0.2],
      ],
      t,
    );
  const inB = (t) => xf(TB(t), [0, 0.3, holdB(t)]);
  const pRel = inB(tRel);
  //
  const dirA = norm(sub(cA0, pRel));
  const upA = norm(reject(add(nA, [0, 0, 0]), dirA));
  const qA0 = qlook(mul(dirA, -1), upA);
  const TA0 = fromCom(qA0, cA0);
  const reachA = half + 0.28 + 0.2,
    chestA = half + 0.3;
  const pCatch = xf(TA0, [0, 0.3, reachA]);
  const vBag = mul(sub(pCatch, pRel), 1 / (tCatch - tRel));
  const speed = clamp((len(vBag) * mass) / (215 + mass), 0.25, 0.45) * ex(0.7, 1);
  const vA = mul(norm(vBag), Math.min(speed, 0.38 / (tStop - tCatch)));
  const wA = mul(norm(cross(upA, dirA)), 0.15 * E);
  const hit = pulse([0, 0, 0], vA, 0.3),
    spin = pulse([0, 0, 0], wA, 0.3);
  const cT = [{ hand: 2, t0: tStop, t1: 99, p: anchor }];
  const trA = simulate({
    t0: -0.5,
    t1: 5.2,
    c: cA0,
    q: qA0,
    contacts: cT,
    ext: (t) => {
      const u = (t - tCatch) / 0.3;
      return u >= 0 && u < 1 ? { a: hit.a(u), al: spin.a(u) } : null;
    },
    phases: [
      {
        t0: tStop,
        t1: tStop + 0.25,
        enter: (st, ph) => {
          ph.c = mad(st.c, st.v, 0.1);
          ph.v = mul(st.v, -0.12);
          ph.q = qmul(qaxis(norm(cross(dirA, upA)), 0.17 * E), st.q);
          ph.shape = 'hit';
        },
      },
      {
        t0: tStop + 0.25,
        t1: 4.8,
        enter: (st, ph) => {
          ph.c = mad(st.c, st.v, 0.5);
          ph.q = qmul(qaxis(norm(cross(dirA, upA)), -0.1 * E), st.q);
        },
      },
    ],
  });
  const TA = (t) => {
    const s = trA.at(t);
    return fromCom(s.q, s.c);
  };
  const inA = (t) => xf(TA(t), [0, 0.3, lerp(reachA, chestA, 1 - (1 - clamp((t - tCatch) / (tChest - tCatch))) ** 2)]);
  const qBagB = (t) => TB(t).q,
    qBagA = (t) => qmul(TA(t).q, qaxis([0, 1, 0], Math.PI));
  const bagT = (t) => {
    if (t <= tRel) return { p: inB(t), q: qBagB(t) };
    if (t >= tCatch) return { p: inA(t), q: qBagA(t) };
    const u = (t - tRel) / (tCatch - tRel);
    return { p: mix(pRel, pCatch, u), q: qslerp(qBagB(tRel), qBagA(tCatch), u) };
  };
  const squash = (t) =>
    (t > tChest - 0.08 ? Math.exp(-Math.max(0, t - tChest - 0.05) * 3) * smooth(tChest - 0.08, tChest + 0.05, t) : 0) *
      ex(0.5, 1) +
    (t > tStop ? 0.4 * Math.exp(-(t - tStop) * 5) : 0);
  //
  const handle = (t, sg, end) => {
    const b = bagT(t);
    return xf(b, [sg * Math.min(0.3, size[0] / 2), 0.02, end * half * 0.6]);
  };
  const bAxis = (t) => qrot(bagT(t).q, [0, 1, 0]);
  for (const s of [0, 1]) {
    const sg = s ? -1 : 1;
    cB.push({
      hold: 'strap',
      on: 'cargo',
      hand: s,
      t0: -9,
      t1: tRel,
      p: (t) => handle(t, sg, -1),
      axis: bAxis,
      thumb: 1,
      release: 0.5,
    });
    cT.push({
      hold: 'strap',
      on: 'cargo',
      hand: s,
      t0: tCatch,
      t1: 99,
      p: (t) => handle(t, -sg, 1),
      axis: bAxis,
      thumb: 1,
      reach: 0.6,
    });
  }
  const open = (s) => ({
    wrist: [(s ? -1 : 1) * 0.34, 0.28, 0.4],
    dir: [0, 0.1, 1],
    back: [s ? -1 : 1, 0.2, 0],
    grip: 0.2,
  });
  const B = perform(trB, { contacts: cB, energy: E, feet: boots(S, face), pelvis: () => [-0.18, 0, 0], free: open });
  const A = perform(trA, {
    contacts: cT,
    energy: E,
    hullR: G.R,
    free: open,
    legs: (s, t) => legPose(s, 0.25 + 0.3 * smooth(tStop, tStop + 0.4, t) * E - 0.2 * smooth(4, 5, t)),
    pelvis: () => [-0.12, 0, 0],
  });
  const contacts = [
    { bag: 'cargo', kind: 'hold', who: 'B', hands: 'LR', t0: 0, t1: tRel },
    { bag: 'cargo', kind: 'catch', who: 'A', hands: 'LR', touch: tCatch, t: tChest, again: tStop, against: 'chest' },
    { tether: 'A', local: true, anchor, after: tCatch },
    { tether: 'A', from: 'cargo' },
  ];
  return {
    A,
    B,
    size,
    anchor,
    contacts,
    bag: (t) => {
      const b = bagT(t);
      return { position: b.p, up: qrot(b.q, [0, 1, 0]), squash: squash(t), matrix: mat(b.q, b.p), size };
    },
    handoff: { t0: tRel, t1: tCatch, from: 'B', to: 'A' },
    events: [
      { t: 0, dur: tDraw, who: 'B', what: 'draws the unit out' },
      { t: tGather, dur: tRel - tGather, who: 'B', what: 'drives the unit across' },
      { t: tCatch, dur: 0.4, who: 'A', what: 'catches the unit' },
      { t: tCatch, dur: tStop - tCatch, who: 'A', what: 'drifts back' },
      { t: tStop, dur: 0.4, who: 'A', what: 'waist tether stops A' },
    ],
  };
}

export { frameAt, comFor, keys, legPose, stance, standAt, boots, legAt, byE };

//
let CREW2 = null,
  loading = null;
/*                                                                        */
export function useCrew2(m) {
  CREW2 = m ? (m.default && typeof m.default === 'object' ? { ...m, ...m.default } : m) : null;
  return CREW2;
}
/*                                              */
export function loadCrew2() {
  return (loading ||= import(new URL('./crew2/index.js', import.meta.url).href).then(useCrew2, async (e) => {
    const m = String(e?.message || e);
    let there = !/ERR_MODULE_NOT_FOUND/.test(String(e?.code)) || !/crew2\/index\.js' imported/.test(m);
    if (there && /fetch|load/i.test(m) && typeof fetch === 'function' && /^http/.test(import.meta.url))
      there = await fetch(new URL('./crew2/index.js', import.meta.url)).then(
        (r) => r.ok,
        () => false,
      );
    if (there) console.warn('[astro] crew2 failed to load:', m);
    return null;
  }));
}
const OWN = { handoff, worker, aboard };
const usable = (name, r) => (name === 'handoff' ? !!(r?.A?.sample && r?.B?.sample) : typeof r?.sample === 'function');
function act(name, cfg, ...a) {
  const f = cfg.crew2 !== false && CREW2?.[name];
  if (typeof f === 'function') {
    try {
      const r = f(...a);
      if (r?.absent && name !== 'handoff') return null;
      if (usable(name, r)) {
        r.from = 'crew2';
        return r;
      }
      if (r) console.warn(`[astro] crew2.${name} returned no sample(t); using our own`);
    } catch (e) {
      console.warn(`[astro] crew2.${name} failed, using our own:`, e?.stack || e);
    }
  }
  return OWN[name](...a);
}
/*                                                                  */
async function actAsync(name, cfg, ...a) {
  const f = cfg.crew2 !== false && CREW2?.[name];
  if (typeof f === 'function') {
    try {
      const r = await f(...a);
      if (r?.absent && name !== 'handoff') return null;
      if (usable(name, r)) {
        r.from = 'crew2';
        return r;
      }
      if (r) console.warn(`[astro] crew2.${name} returned no sample(t); using our own`);
    } catch (e) {
      console.warn(`[astro] crew2.${name} failed, using our own:`, e?.stack || e);
    }
  }
  return OWN[name](...a);
}

/*                                                                                        */
export function softOf(v, shot) {
  if (typeof v === 'function') v = v(shot);
  if (v && !Array.isArray(v) && typeof v === 'object')
    v = v[shot] || (v.contacts || v.list ? [].concat(v.contacts || v.list) : [v]);
  return (v || []).filter(
    (c) =>
      c &&
      typeof c === 'object' &&
      !(typeof c.hand === 'number' && c.bag == null && c.tether == null) &&
      (c.bag != null ||
        c.tether != null ||
        c.kind ||
        c.type ||
        c.object ||
        c.prop ||
        c.event ||
        c.what ||
        c.release != null),
  );
}
const sameThing = (a, b) =>
  (a.bag && a.bag === b.bag) ||
  (a.tether && a.tether === b.tether && (a.from || '') === (b.from || '') && !!a.local === !!b.local);

function assemble(shot, G, E, cfg, got) {
  const { h, A, B, C } = got,
    cast = Object.fromEntries(Object.entries({ A, B, C }).filter(([, v]) => v));
  const src = [h, A, B, C].filter(Boolean);
  const own = [],
    theirs = [];
  for (const r of src)
    for (const k of ['contacts', 'softContacts'])
      (r.from === 'crew2' || (h?.from && (r === A || r === B)) ? theirs : own).push(...softOf(r[k], shot));
  if (cfg.crew2 !== false && CREW2?.contacts) theirs.push(...softOf(CREW2.contacts, shot));
  let contacts = [...theirs, ...own.filter((c) => !theirs.some((d) => sameThing(c, d)))];
  //
  if (h && !contacts.some((c) => c.tether == null && !/tool|hip/.test(String(c.bag || c.type || '')))) {
    const ho = h.handoff;
    if (ho && ho.t0 != null && ho.t1 != null)
      contacts.unshift(
        { bag: 'cargo', kind: 'hold', who: ho.from || 'B', hands: ho.fromHands || 'LR', t0: 0, t1: ho.t0 },
        { bag: 'cargo', kind: 'catch', who: ho.to || 'A', hands: ho.toHands || ho.hands, t: ho.t1, against: 'chest' },
      );
    else contacts = contacts.filter((c) => !c.bag);
  }
  for (const id of ['A', 'B'])
    if (cast[id] && !contacts.some((c) => c.tether === id && !c.from && !c.local)) contacts.push({ tether: id });
  //
  if (!h && A?.lineFor)
    for (const [id, line] of Object.entries(A.lineFor)) {
      const mine = (c) => c.tether === id && !c.from;
      if (cast[id] && !contacts.some((c) => mine(c) && (c.anchor || c.local || c.off)))
        contacts = contacts.map((c) => (mine(c) ? { ...c, ...line } : c));
    }
  const props = [];
  for (const r of src) if (r.props) props.push(r.props);
  if (cfg.crew2 !== false && CREW2?.props)
    props.push(
      typeof CREW2.props === 'function'
        ? (ctx, crew) => CREW2.props(ctx, crew, shot)
        : CREW2.props[shot] || (Array.isArray(CREW2.props) ? CREW2.props : null),
    );
  const anchor =
    src.find((r) => r.anchor)?.anchor ??
    (cfg.crew2 !== false && CREW2?.anchor
      ? typeof CREW2.anchor === 'function'
        ? CREW2.anchor(shot, G)
        : Array.isArray(CREW2.anchor)
          ? CREW2.anchor
          : CREW2.anchor[shot]
      : undefined);
  const base = h
    ? h.events || []
    : shot === 'wide'
      ? [
          ...(A?.events || [{ t: 0, dur: 5, who: 'A', what: 'cruises the rail' }]),
          ...(!B || B.events ? [] : [{ t: 2.2, dur: 0.3, who: 'B', what: 'tool kick' }]),
          ...(!C || C.events ? [] : [{ t: 1.4, dur: 1.8, who: 'C', what: 'hooks out a tool bag' }]),
        ]
      : A.events || [];
  const extra = (h ? [C] : [B, C]).flatMap((r) => r?.events || []);
  const out = {
    ...(h || {}),
    cast,
    events: extra.length ? [...base, ...extra].sort((a, b) => a.t - b.t) : base,
    contacts,
    props: props.filter(Boolean),
  };
  if (anchor) out.anchor = anchor;
  else delete out.anchor;
  if (!h && A?.proposedCamera) out.proposedCamera = A.proposedCamera;
  if (!h && A?.proposedSun) out.proposedSun = A.proposedSun;
  if (!h && A?.proposedFocus) out.proposedFocus = A.proposedFocus;
  return out;
}
const plan = (shot, E, withB, withC) =>
  shot === 'work-2'
    ? [
        ['h', 'handoff', [E]],
        ['C', 'aboard', [E * 0.67, 0.3]],
      ]
    : shot === 'wide'
      ? [
          ['B', 'worker', [E]],
          ['C', 'aboard', [E, 0]],
        ]
      : [
          ['B', 'worker', [E]],
          ['C', 'aboard', [E, 0.2]],
        ].filter((a) => (a[0] === 'B' ? withB : withC));
const fill = (shot, G, E, got) => {
  if (got.h) {
    got.A = got.h.A;
    got.B = got.h.B;
  } else got.A = shot === 'wide' ? cruise(G, E, G.opt || {}) : traverse(G, E, G.opt || {});
  return got;
};

export function forShot(shot, G, E, cfg = {}) {
  G.opt = optOf(cfg);
  if (cfg.solo) {
    const A = traverse(G, E, optOf(cfg) || {});
    return {
      cast: { A },
      events: A.events,
      contacts: softOf(A.softContacts, shot),
      props: A.props ? [A.props] : [],
      proposedCamera: A.proposedCamera,
      proposedSun: A.proposedSun,
    };
  }
  const c = { ...cfg, shot },
    got = {};
  for (const [k, name, a] of plan(shot, E, withB(cfg), cfg.withC)) got[k] = act(name, cfg, G, ...a, c);
  return assemble(shot, G, E, cfg, fill(shot, G, E, got));
}
//
const OWN_SHOTS = ['wide', 'work', 'work-2'];
/*                                                                                                                         */
export async function shotFrom(shot, G, E, cfg = {}) {
  if (cfg.shots === false || !/^[\w-]+$/.test(String(shot))) return null;
  if (OWN_SHOTS.includes(shot) && !cfg.shots) return null;
  let mod;
  try {
    mod = await import(new URL(`./shots/${shot}/index.js`, import.meta.url).href);
  } catch (e) {
    if (!OWN_SHOTS.includes(shot))
      console.warn(`[astro] shots/${shot}/index.js did not load, using work:`, e?.message || e);
    return null;
  }
  const f = mod.perform || mod.default?.perform || mod.default;
  if (typeof f !== 'function') return null;
  try {
    const r = await f(G, E, { ...cfg, shot });
    if (!r) return null;
    const cast = {};
    for (const id of new Set([...Object.keys(r.cast || {}), 'A', 'B', 'C'])) {
      const p = r.cast?.[id] ?? r[id];
      if (typeof p?.sample === 'function') cast[id] = p;
      else if (typeof p === 'function') cast[id] = { sample: p };
    }
    const contacts = [
      ...softOf(r.contacts || [], shot),
      ...Object.values(cast).flatMap((p) => softOf(p.softContacts || [], shot)),
    ];
    const src = [r, ...Object.values(cast)];
    const pick = (k) => src.find((s) => s[k])?.[k];
    const events =
      r.events ||
      Object.entries(cast)
        .flatMap(([id, p]) => (p.events || []).map((e) => ({ who: id, ...e })))
        .sort((a, b) => a.t - b.t);
    const props = src.flatMap((s) => [].concat(s.props || [])).filter(Boolean);
    return {
      ...r,
      supplied: true,
      cast,
      events,
      contacts,
      props,
      proposedCamera: pick('proposedCamera'),
      proposedSun: pick('proposedSun'),
    };
  } catch (e) {
    console.warn(`[astro] shots/${shot} failed:`, e?.stack || e);
    return null;
  }
}

export async function forShotAsync(shot, G, E, cfg = {}) {
  return __native(shot, G, E, cfg, __acts, () => forShotAsync__own(shot, G, E, cfg));
}
async function forShotAsync__own(shot, G, E, cfg = {}) {
  if (cfg.solo) return forShot(shot, G, E, cfg);
  const given = await shotFrom(shot, G, E, cfg);
  if (given) return given;
  G.opt = optOf(cfg);
  if (cfg.crew2 !== false) await loadCrew2();
  const c = { ...cfg, shot },
    got = {};
  for (const [k, name, a] of plan(shot, E, withB(cfg), cfg.withC)) got[k] = await actAsync(name, cfg, G, ...a, c);
  return assemble(shot, G, E, cfg, fill(shot, G, E, got));
}

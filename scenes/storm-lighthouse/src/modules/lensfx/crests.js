import { initSpans, pickSet, crestSpan, patchEnd, SHOT_NO } from './tail.js';
const WIND_DEG = (Math.atan2(0.34, 0.94) * 180) / Math.PI;
const D2R = Math.PI / 180;

export const VIEWS = {
  crag: {
    p0: [73, 36, -229.2],
    p1: [110.4, 35, -188.9],
    a0: [-30, 25, -18],
    a1: [-16, 26, -15],
    mm: 36.5,
    t0: 4.7,
    d: 6.2,
  },
  pier: {
    p0: [-115.8, 25, 125.1],
    p1: [-95.8, 24, 132.4],
    a0: [-22, 22, 28],
    a1: [-20, 22, 28],
    mm: 28,
    t0: 0.9,
    d: 3.8,
  },
  cove: { p0: [-93.2, 26, 151.9], p1: [-56, 25, 146.5], a0: [-22, 25, -8], a1: [-15, 25, -8], mm: 32, t0: 12.1, d: 7 },
};
const lerp3 = (a, b, u) => a.map((x, i) => x + (b[i] - x) * u);

export function ground(view, sx, sy, t = VIEWS[view].d / 2) {
  const V = VIEWS[view],
    u = Math.min(1, Math.max(0, t / V.d)),
    p = lerp3(V.p0, V.p1, u),
    a = lerp3(V.a0, V.a1, u);
  let fx = a[0] - p[0],
    fz = a[2] - p[2];
  const l = Math.hypot(fx, fz);
  fx /= l;
  fz /= l;
  const tv = 12 / V.mm,
    th = (tv * 16) / 9,
    pitch = Math.atan2(a[1] - p[1], l);
  const d = p[1] / Math.tan(Math.max(0.03, Math.atan(-sy * tv) - pitch));
  return [p[0] + fx * d - fz * sx * th * d, p[2] + fz * d + fx * sx * th * d];
}

export const celerity = (lam) => Math.sqrt((9.81 * lam) / (2 * Math.PI));

let n0 = 1;
const C = (view, t, sx, sy, o = {}) => {
  const lam = o.lam ?? 70;
  return {
    view,
    at: ground(view, sx, sy, t),
    t: VIEWS[view].t0 + t,
    dir: WIND_DEG + (o.turn ?? 0),
    ride: 0,
    lam,
    c: celerity(lam),
    H: o.H ?? 6,
    len: o.len ?? 70,
    b: o.b ?? -3,
    dur: o.dur ?? 8,
    s0: o.s0 ?? 0,
    brk: o.brk ?? 1,
    life: o.life ?? 10,
    span: o.span ?? 45,
    rs: o.rs ?? 1,
    rr: o.rr ?? 1,
    peel: o.peel ?? 18,
    foam: o.foam ?? 1,
    seed: o.seed ?? 3.7 + 11.3 * n0++,
  };
};

function train(view, t, sx, sy, o, cells) {
  const o0 = ground(view, sx, sy, t),
    a = (WIND_DEG + o.turn) * D2R,
    d = [Math.cos(a), Math.sin(a)];
  return cells.map(([i, q = {}]) => {
    const c = C(view, t, sx, sy, { ...o, ...q });
    const al = i * o.lam,
      ac = q.dc ?? 0;
    c.at = [o0[0] + d[0] * al - d[1] * ac, o0[1] + d[1] * al + d[0] * ac];
    return c;
  });
}

const W0 = [0.9406, 0.3402];
function rider(view, kind, at, t, off, c, o) {
  const mid = o.mid ?? 0;
  return {
    view,
    ride: kind,
    at: [at[0] - W0[1] * (off + mid), at[1] + W0[0] * (off + mid)],
    t,
    dir: Math.atan2(W0[1], W0[0]) / D2R,
    c,
    lam: 0,
    H: o.H ?? 9,
    len: 400,
    b: o.b,
    dur: o.dur,
    s0: 0,
    brk: o.brk ?? 1,
    life: 11,
    span: o.span,
    seed: mid,
    rs: o.rs ?? 1,
    rr: o.rr ?? 1,
    peel: o.peel ?? 40,
    foam: o.foam ?? 1,
  };
}
export const CRESTS = [
  rider('crag', 1, [-27.5, -6.6], 7.3, -60, 12.4535, {
    mid: -40,
    span: 70,
    b: -3.8,
    dur: 5.0,
    H: 10,
    rs: 0.8,
    rr: 0.65,
    foam: 0.9,
  }),
  ...train(
    'pier',
    2.2,
    0.25,
    -0.74,
    { lam: 64, turn: 80, H: 7.7, len: 110, span: 48, b: -5, dur: 12, peel: 25, rs: 0.92, rr: 0.8, foam: 0.85 },
    [
      [0, { s0: -10 }],
      [-1, { s0: 10, H: 7.1, dc: 40 }],
    ],
  ),
  ...train(
    'cove',
    2.0,
    -0.1,
    -0.78,
    { lam: 80, turn: 50, H: 6.5, len: 90, span: 40, b: -6, dur: 14, peel: 25, foam: 0.45, rs: 0.8, rr: 0.72 },
    [
      [0, { s0: 15 }],
      [-1, { s0: 10, b: -3, dc: -10 }],
    ],
  ),
];

const lane = (view, sx, sy, r, keep, flank, guard) => ({ view, at: ground(view, sx, sy), r, keep, flank, guard });
export const LANES = [
  lane('crag', 0.1, -0.8, 130, 0.8, 1.0, [-26, -8, 70]),
  lane('pier', 0, -0.85, 90, 0.35, 0.5, [-28, 44, 12]),
  lane('cove', 0, -0.85, 100, 0.45, 0.5, [-22, -18, 50]),
];

export const DOMAINS = { crag: [10, -85, 130], pier: [-50, 65, 100], cove: [-40, 55, 110] };

export const SUPPRESS = [];
export const MAXS = 4;

export const MAXC = 6;

export const LANE_I = 1 + MAXC * 4,
  LOOK_I = LANE_I + 3,
  SUP_I = LOOK_I + 8,
  EXT_I = SUP_I + MAXS * 3,
  X_I = EXT_I + MAXC,
  M_I = X_I + 5,
  FS_I = M_I + 1,
  TABLE = FS_I + 1;
export const ST_I = M_I - 2;

export const REPAIR = { crag: 1, pier: 1, cove: 0 };

export const LEAN = { crag: 1, pier: 1, cove: 1 };

export const SETTLE = { cove: { at: 3.35, span: 0.7, roll: 0, foam: 0.8, stag: 1.0, mat: 0.6, last: 3.0 } };
const rel = (a) => a - 24 * Math.floor((a + 12) / 24);

initSpans(VIEWS);
export const setAt = (t, shot) => pickSet(t, shot);
export function fillTable(out, t, K, live = true, shot, sup = SUPPRESS) {
  out.fill(0);
  let n = 0;
  const set = setAt(t, shot);
  const on = live ? K.fxSwell : 0;
  if (on > 0)
    for (const c of CRESTS) {
      if (c.view !== set || n >= MAXC) continue;
      const tau = rel(t - c.t);
      const a = c.dir * D2R,
        k = 4 + n * 16;
      out.set(
        [
          c.at[0],
          c.at[1],
          Math.cos(a),
          Math.sin(a),
          tau,
          c.c,
          c.H * on,
          c.len,
          c.b,
          crestSpan(c)[1],
          c.s0,
          c.brk * K.fxBreak,
          crestSpan(c)[0],
          c.seed,
          c.ride,
          c.span,
        ],
        k,
      );
      out.set([c.rs, c.rr, c.peel, c.foam], (EXT_I + n) * 4);
      n++;
    }
  let L = null;
  if (on > 0) for (const l of LANES) if (l.view === set) L = l;
  out.set([n, on, live ? K.fxBreak : 0, live ? K.fxMotion : 0], 0);
  out[X_I * 4] = live ? (REPAIR[set] ?? 0) * (K.fxRepair ?? 1) : 0;
  if (live) {
    const cr = set === 'crag' ? 1 : 0;
    out.set(
      [
        (LEAN[set] ?? 0) * (K.fxLean ?? 1),
        cr * (K.fxTravel ?? 1) * (on > 0 ? 1 : 0),
        cr * (K.fxSheets ?? 1),
        cr * (K.fxSoften ?? 1),
        cr * (K.fxThin ?? 1),
        0,
        0,
      ],
      X_I * 4 + 1,
    );
  }
  out[X_I * 4 + 7] = SHOT_NO[set] || 0;
  const St = SETTLE[set],
    sk = live && on > 0 && St ? Math.min(1, Math.max(0, K.fxSettle ?? 1)) : 0;
  if (sk > 0)
    out.set(
      [
        sk,
        VIEWS[set].t0 + St.at,
        St.span,
        1 - (1 - St.roll) * sk,
        1 - (1 - St.foam) * sk,
        St.stag,
        (St.mat ?? 0) * sk,
        Math.max(St.last ?? 3, 0.1),
      ],
      ST_I * 4,
    );
  const ck = Math.min(1, on) * K.fxCalm;
  out.set(L ? [L.at[0], L.at[1], L.r, 1 - (1 - L.keep) * ck] : [0, 0, 1, 1], LANE_I * 4);
  out.set([L ? 1 - (1 - L.flank) * ck : 1, t, K.fxFar * on, K.fxWake], LANE_I * 4 + 4);
  const c0 = CRESTS.find((c) => c.view === set && !c.ride);
  out.set([...(L ? L.guard : [0, 0, 0]), (c0 ? c0.dir : WIND_DEG) * D2R], LANE_I * 4 + 8);
  let m = 0;
  for (const s of sup) {
    if (m >= MAXS) break;
    if (s.shot && s.shot !== set) continue;
    let w = 1;
    if (s.w !== undefined) w = s.w;
    else if (s.t0 !== undefined) {
      const f = s.fade ?? 0.5;
      w = Math.min(1, Math.max(0, Math.min((t - s.t0) / f + 1, (patchEnd(s, set) - t) / f + 1)));
    }
    if (w <= 0) continue;
    const a = s.angle ?? 0;
    out.set(
      [
        s.x,
        s.z,
        s.hx,
        s.hz ?? s.hx,
        Math.cos(a),
        Math.sin(a),
        Math.max(s.feather ?? 10, 0.5),
        (s.crest ?? 1) * w,
        (s.foam ?? 1) * w,
        1,
        (s.clear ?? 0) * w,
        0,
      ],
      (SUP_I + m * 3) * 4,
    );
    m++;
  }
  return n;
}
